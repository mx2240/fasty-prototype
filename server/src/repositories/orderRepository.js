import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { Order } from '../models/Order.js';
import { memoryStore } from './memoryStore.js';
import { notFound } from '../utils/ApiError.js';
import { inventoryRepository } from './inventoryRepository.js';

const normalize = (doc, { includePickupPin = false } = {}) => {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const { _id, __v, ...rest } = obj;
  const order = { ...rest, id: String(_id ?? obj.id ?? obj.orderNumber) };
  if (!includePickupPin && order.warehouse && typeof order.warehouse === 'object') {
    const { pickupPin: _pickupPin, qrReference: _qrReference, ...warehouse } = order.warehouse;
    if (Array.isArray(warehouse.bags)) {
      warehouse.bags = warehouse.bags.map(({ qrReference: _bagQr, warehouseQrVerifiedAt: _warehouseVerified, warehouseQrVerifiedBy: _warehouseVerifier, riderQrVerifiedAt: _riderVerified, riderQrVerifiedBy: _riderVerifier, ...bag }) => bag);
    }
    order.warehouse = warehouse;
  }
  return order;
};

export const orderRepository = {
  async create(order) {
    if (env.dbMode === 'mongodb') {
      const doc = await Order.create(order);
      return normalize(doc);
    }
    const record = {
      ...order,
      id: order.orderNumber,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    memoryStore.orders.unshift(record);
    return normalize(record);
  },

  async findByOrderNumber(orderNumber, { includePickupPin = false } = {}) {
    if (env.dbMode === 'mongodb') {
      const query = Order.findOne({ orderNumber });
      if (includePickupPin) query.select('+warehouse.pickupPin');
      const doc = await query.lean();
      return doc ? normalize(doc, { includePickupPin }) : null;
    }
    const record = memoryStore.orders.find((o) => o.orderNumber === orderNumber);
    return record ? normalize(record, { includePickupPin }) : null;
  },

  async list() {
    if (env.dbMode === 'mongodb') {
      const docs = await Order.find().sort({ createdAt: -1 }).lean();
      return docs.map(normalize);
    }
    return memoryStore.orders.map(normalize);
  },

  /**
   * Updates an order by its public order number. The patch is validated and saved.
   */
  async update(id, patch) {
    if (env.dbMode === 'mongodb') {
      const updated = await Order.findOneAndUpdate(
        { orderNumber: id },
        { $set: patch },
        { new: true, runValidators: true }
      ).lean();
      if (!updated) throw notFound('Order not found');
      return normalize(updated);
    }
    const record = memoryStore.orders.find((o) => o.id === id || o.orderNumber === id);
    if (!record) throw notFound('Order not found');
     for (const [key, value] of Object.entries(patch)) {
       const parts = key.split('.');
       let target = record;
       parts.slice(0, -1).forEach((part) => {
         target[part] = { ...(target[part] || {}) };
         target = target[part];
       });
       target[parts.at(-1)] = value;
     }
     return normalize(record);
  },

  /**
   * Claims an order cancellation and releases its inventory atomically in
   * MongoDB. The conditional order update is the concurrency guard; the
   * transaction rolls the order update back if any release fails.
   */
  async finalizeCancellationWithInventory({
    orderNumber,
    items = [],
    filter = {},
    patch = {}
  }) {
    if (env.dbMode !== 'mongodb') {
      await inventoryRepository.release(items);
      return this.update(orderNumber, patch);
    }

    const session = await mongoose.startSession();
    let result = null;
    try {
      await session.withTransaction(async () => {
        const updated = await Order.findOneAndUpdate(
          {
            orderNumber,
            ...filter,
            inventoryReleasedAt: { $in: [null] }
          },
          { $set: patch },
          { new: true, runValidators: true, session }
        ).lean();

        if (!updated) return;

        await inventoryRepository.release(items, { session, strict: true });
        result = normalize(updated);
      });
      return result;
    } finally {
      await session.endSession();
    }
  }
};
