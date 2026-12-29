import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import { Product } from '../models/Product.js';
import { InventoryMovement } from '../models/InventoryMovement.js';
import { memoryStore } from './memoryStore.js';
import { productView } from '../utils/availability.js';
import { badRequest, notFound } from '../utils/ApiError.js';

const toNumber = (value, fallback) => {
  if (value === null || value === undefined || value === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const normalizeMovement = (doc) => {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  return { ...obj, id: String(obj._id ?? obj.id) };
};

const findProductRecord = (id) => memoryStore.products.find((p) => p.id === id || p.slug === id) || null;

export const inventoryRepository = {
  async reserve(items = []) {
    const reservations = [];
    try {
      for (const item of items) {
        const quantity = Number(item.quantity);
        if (!Number.isInteger(quantity) || quantity < 1) throw badRequest('Invalid inventory reservation quantity');
        if (env.dbMode === 'mongodb') {
          const product = await Product.findOneAndUpdate(
            {
              $or: [{ _id: item.productId }, { slug: item.productId }],
              $expr: { $gte: [{ $subtract: ['$stock', '$reserved'] }, quantity] }
            },
            { $inc: { reserved: quantity } },
            { new: true, runValidators: true }
          );
          if (!product) throw badRequest(`Insufficient available stock for ${item.name || item.productId}`);
          reservations.push({ productId: String(product._id), quantity });
        } else {
          const product = findProductRecord(item.productId);
          if (!product) throw notFound('Product not found');
          const available = toNumber(product.stock, 0) - toNumber(product.reserved, 0);
          if (available < quantity) throw badRequest(`Insufficient available stock for ${product.name}`);
          product.reserved = toNumber(product.reserved, 0) + quantity;
          reservations.push({ productId: product.id, quantity });
        }
      }
      return reservations;
    } catch (error) {
      if (reservations.length) await this.release(reservations);
      throw error;
    }
  },

  async release(items = [], { session, strict = false } = {}) {
    for (const item of items) {
      const quantity = Number(item.quantity);
      if (!Number.isInteger(quantity) || quantity < 1) continue;
      if (env.dbMode === 'mongodb') {
        const result = await Product.updateOne(
          {
            $or: [{ _id: item.productId }, { slug: item.productId }],
            reserved: { $gte: quantity }
          },
          { $inc: { reserved: -quantity } },
          session ? { session } : {}
        );
        if (result.matchedCount !== 1 && strict) {
          throw badRequest(`Unable to release inventory for ${item.name || item.productId}`);
        }
      } else {
        const product = findProductRecord(item.productId);
        if (!product || toNumber(product.reserved, 0) < quantity) {
          if (strict) throw badRequest(`Unable to release inventory for ${item.name || item.productId}`);
          continue;
        }
        product.reserved -= quantity;
      }
    }
  },

  /**
   * Converts a reservation into fulfilled stock. Picked quantities reduce stock;
   * any reserved quantity that was not picked is released without reducing stock.
   */
  async commit(items = []) {
    for (const item of items) {
      const reservedQuantity = Number(item.quantity);
      const fulfilledQuantity = Math.max(0, Math.min(
        reservedQuantity,
        Number(item.pickedQuantity || 0)
      ));
      if (!Number.isInteger(reservedQuantity) || reservedQuantity < 1) continue;
      if (!Number.isInteger(fulfilledQuantity)) throw badRequest('Invalid fulfilled inventory quantity');

      if (env.dbMode === 'mongodb') {
        const product = await Product.findOneAndUpdate(
          {
            $or: [{ _id: item.productId }, { slug: item.productId }],
            reserved: { $gte: reservedQuantity },
            stock: { $gte: fulfilledQuantity }
          },
          { $inc: { stock: -fulfilledQuantity, reserved: -reservedQuantity } },
          { new: true, runValidators: true }
        );
        if (!product) throw badRequest(`Unable to commit inventory for ${item.name || item.productId}`);
      } else {
        const product = findProductRecord(item.productId);
        if (!product) throw notFound('Product not found');
        const reserved = toNumber(product.reserved, 0);
        const stock = toNumber(product.stock, 0);
        if (reserved < reservedQuantity || stock < fulfilledQuantity) {
          throw badRequest(`Unable to commit inventory for ${item.name || item.productId}`);
        }
        product.stock = stock - fulfilledQuantity;
        product.reserved = reserved - reservedQuantity;
      }
    }
  },

  /**
   * All products with availability view, optionally filtered by search (name/{category}).
   */
  async list({ search } = {}) {
    if (env.dbMode === 'mongodb') {
      const docs = await Product.find({}).lean();
      return docs
        .filter((p) => !search || matchesSearch(p, search.trim().toLowerCase()))
        .map(productView);
    }
    const term = search?.trim().toLowerCase();
    return memoryStore.products
      .filter((p) => !term || matchesSearch(p, term))
      .map(productView);
  },

  /**
   * Product with availability view plus recent movements.
   */
  async getByProductId(id) {
    const product = await this.findProduct(id);
    if (!product) throw notFound('Product not found');
    const movements = await this.movementsFor(id);
    return { ...product, movements };
  },

  /**
   * Adjusts stock. Negative results are rejected, and stock can never drop
   * below the reserved quantity.
   */
  async adjust(productId, payload = {}) {
    const quantity = payload.quantity;
    if (!Number.isInteger(quantity)) {
      throw badRequest('Quantity must be a whole number');
    }

    let target = null;
    if (env.dbMode === 'mongodb') {
      target = await Product.findOne({ $or: [{ _id: productId }, { slug: productId }] });
    } else {
      target = findProductRecord(productId);
    }
    if (!target) throw notFound('Product not found');

    const stock = toNumber(target.stock, 0);
    const reserved = Math.max(0, toNumber(target.reserved, 0));
    const newStock = stock + quantity;
    if (newStock < 0) {
      throw badRequest('Stock cannot go negative');
    }
    if (newStock < reserved) {
      throw badRequest('Cannot reduce stock below the reserved quantity');
    }

    target.stock = newStock;
    if (env.dbMode === 'mongodb') {
      await target.save();
    }

    const resolvedProductId = String(target.id ?? target._id ?? productId);
    const movement = {
      productId: resolvedProductId,
      productName: target.name,
      type: quantity > 0 ? 'restock' : 'adjustment',
      delta: quantity,
      reason: payload.reason ?? '',
      note: payload.note ?? ''
    };

    if (env.dbMode === 'mongodb') {
      await InventoryMovement.create(movement);
    } else {
      memoryStore.inventoryMovements.push({
        ...movement,
        id: randomUUID(),
        createdAt: new Date().toISOString()
      });
    }

    return productView(target);
  },

  async movementsFor(productId) {
    const product = await this.findProduct(productId);
    if (!product) throw notFound('Product not found');
    if (env.dbMode === 'mongodb') {
      const docs = await InventoryMovement.find({ productId }).sort({ createdAt: -1 }).lean();
      return docs.map(normalizeMovement);
    }
    return memoryStore.inventoryMovements
      .filter((m) => m.productId === productId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((m) => normalizeMovement(m));
  },

  async findProduct(id) {
    if (env.dbMode === 'mongodb') {
      const doc = await Product.findOne({ $or: [{ _id: id }, { slug: id }] }).lean();
      return doc ? productView(doc) : null;
    }
    const product = findProductRecord(id);
    return product ? productView(product) : null;
  }
};

function matchesSearch(product, term) {
  return (
    String(product.name ?? '').toLowerCase().includes(term) ||
    String(product.category ?? '').toLowerCase().includes(term)
  );
}
