import { env } from '../config/env.js';
import { Product } from '../models/Product.js';
import { memoryStore } from './memoryStore.js';
import { productView } from '../utils/availability.js';
import { ApiError } from '../utils/ApiError.js';
import { badRequest, notFound } from '../utils/ApiError.js';
import { barcodeFromSeed, isValidBarcode, normalizeBarcode } from '../utils/barcode.js';
import {
  applySession,
  getActiveMongoSession,
  sessionOptions
} from './transactionSession.js';

const isObjectId = (value) => /^[a-f\d]{24}$/i.test(String(value));
const idFilter = (id) => (isObjectId(id)
  ? { $or: [{ _id: id }, { slug: id }] }
  : { slug: id });

const normalize = (doc) => {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  return { ...obj, id: String(obj._id ?? obj.id) };
};

const slugify = (name) =>
  String(name)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'product';

const matchesSearch = (product, term) =>
  product.name.toLowerCase().includes(term) ||
  product.category.toLowerCase().includes(term);

const ensureMemoryBarcodes = () => {
  const used = new Set(memoryStore.products.map((product) => normalizeBarcode(product.barcode)).filter(Boolean));
  for (const product of memoryStore.products) {
    if (!product.barcode) {
      product.barcode = barcodeFromSeed(product.id || product.slug || product.name, used);
      used.add(product.barcode);
    }
  }
};

const validateBarcodeInput = (value) => {
  const barcode = normalizeBarcode(value);
  if (barcode && !isValidBarcode(barcode)) throw badRequest('Barcode must contain 8 to 14 digits');
  return barcode;
};

const ensureMongoBarcodes = async () => {
  if (env.dbMode !== 'mongodb') return;
  const session = getActiveMongoSession();
  const missing = await applySession(
    Product.find({ $or: [{ barcode: '' }, { barcode: null }, { barcode: { $exists: false } }] })
      .select('_id slug name barcode'),
    session
  ).lean();
  if (!missing.length) return;
  const used = new Set((await applySession(
    Product.find({ barcode: { $gt: '' } }).select('barcode'),
    session
  ).lean()).map((item) => item.barcode));
  for (const product of missing) {
    const barcode = barcodeFromSeed(product._id.toString() || product.slug || product.name, used);
    await Product.updateOne(
      { _id: product._id },
      { $set: { barcode } },
      sessionOptions(session)
    );
    used.add(barcode);
  }
};

export const catalogRepository = {
  async list({ category, search } = {}) {
    await ensureMongoBarcodes();
    if (env.dbMode !== 'mongodb') ensureMemoryBarcodes();
    if (env.dbMode === 'mongodb') {
      const filter = { isActive: true };
      if (category) filter.category = category;
      if (search) {
        filter.$or = [
          { name: { $regex: search, $options: 'i' } },
          { category: { $regex: search, $options: 'i' } }
        ];
      }
      const docs = await applySession(
        Product.find(filter).sort({ category: 1, name: 1 }),
        getActiveMongoSession()
      ).lean();
      return docs.map(normalize);
    }

    const term = search?.trim().toLowerCase();
    return memoryStore.products
      .filter((p) => p.isActive !== false)
      .filter((p) => !category || p.category.toLowerCase() === category.toLowerCase())
      .filter((p) => !term || matchesSearch(p, term))
      .map(normalize);
  },

  async listCategories() {
    const products = await this.list();
    return [...new Set(products.map((p) => p.category))].sort();
  },

  async findById(id) {
    await ensureMongoBarcodes();
    if (env.dbMode !== 'mongodb') ensureMemoryBarcodes();
    if (env.dbMode === 'mongodb') {
      const doc = await applySession(
        Product.findOne(idFilter(id)),
        getActiveMongoSession()
      ).lean();
      return doc ? normalize(doc) : null;
    }
    const product = memoryStore.products.find((p) => p.id === id || p.slug === id);
    return product ? normalize(product) : null;
  },

  async findBySlug(slug) {
    await ensureMongoBarcodes();
    if (env.dbMode === 'mongodb') {
      const doc = await applySession(
        Product.findOne({ slug }),
        getActiveMongoSession()
      ).lean();
      return doc ? productView(doc) : null;
    }
    const product = memoryStore.products.find((p) => p.slug === slug);
    return product ? productView(product) : null;
  },

  async findByBarcode(value) {
    const barcode = normalizeBarcode(value);
    if (!isValidBarcode(barcode)) throw badRequest('Barcode must contain 8 to 14 digits');
    await ensureMongoBarcodes();
    if (env.dbMode === 'mongodb') {
      const doc = await applySession(
        Product.findOne({ barcode }),
        getActiveMongoSession()
      ).lean();
      return doc ? productView(doc) : null;
    }
    ensureMemoryBarcodes();
    const product = memoryStore.products.find((item) => item.barcode === barcode);
    return product ? productView(product) : null;
  },

  /**
   * Admin product list: all products (active and inactive), with search and category filters.
   */
  async listAdmin({ search, category } = {}) {
    if (env.dbMode !== 'mongodb') ensureMemoryBarcodes();
    if (env.dbMode === 'mongodb') {
      const filter = {};
      if (category) filter.category = category;
      if (search) {
        filter.$or = [
          { name: { $regex: search, $options: 'i' } },
          { category: { $regex: search, $options: 'i' } }
        ];
      }
      const docs = await applySession(
        Product.find(filter).sort({ category: 1, name: 1 }),
        getActiveMongoSession()
      ).lean();
      return docs.map(productView);
    }

    const term = search?.trim().toLowerCase();
    return memoryStore.products
      .filter((p) => !category || p.category.toLowerCase() === category.toLowerCase())
      .filter((p) => !term || matchesSearch(p, term))
      .map(productView);
  },

  async createProduct(input) {
    const data = { ...input };
    if (!data.name || !data.category || !data.unit || typeof data.priceGhs !== 'number') {
      throw badRequest('Product requires name, category, unit and priceGhs');
    }
    if (!data.slug) {
      data.slug = slugify(data.name);
    }
    const clash = await this.findBySlug(data.slug);
    if (clash) {
      throw new ApiError(409, 'A product with this slug already exists');
    }
    data.barcode = validateBarcodeInput(data.barcode) || '';
    const barcodeExists = data.barcode && (env.dbMode === 'mongodb'
      ? await Product.exists({ barcode: data.barcode })
      : (ensureMemoryBarcodes(), memoryStore.products.some((product) => product.barcode === data.barcode)));
    if (barcodeExists) throw new ApiError(409, 'A product with this barcode already exists');
    if (!data.barcode) {
      const used = env.dbMode === 'mongodb'
        ? new Set((await Product.find({ barcode: { $nin: ['', null] } }).select('barcode').lean()).map((item) => item.barcode))
        : (ensureMemoryBarcodes(), new Set(memoryStore.products.map((product) => product.barcode)));
      data.barcode = barcodeFromSeed(data.id || data.slug || data.name, used);
    }

    const record = {
      id: data.id ?? data.slug,
      slug: data.slug,
      name: data.name,
      category: data.category,
      unit: data.unit,
      priceGhs: data.priceGhs,
      stock: data.stock ?? 0,
      reserved: data.reserved ?? 0,
      lowStockThreshold: data.lowStockThreshold ?? 5,
      shelfLocation: data.shelfLocation ?? '',
      emoji: data.emoji ?? '🛒',
      accent: data.accent ?? '#FCE7F3',
      origin: data.origin ?? 'Kumasi, Ghana',
      description: data.description ?? '',
      image: data.image ?? '',
      sku: data.sku ?? '',
      barcode: data.barcode ?? '',
      isActive: data.isActive ?? true
    };

    if (env.dbMode === 'mongodb') {
      const session = getActiveMongoSession();
      const doc = session
        ? (await Product.create([record], { session }))[0]
        : await Product.create(record);
      return productView(doc);
    }

    memoryStore.products.push(record);
    return productView(record);
  },

  async updateProduct(id, patch) {
    if (!patch || Object.keys(patch).length === 0) {
      throw badRequest('At least one field is required');
    }
    const nextPatch = { ...patch };
    if (Object.prototype.hasOwnProperty.call(nextPatch, 'barcode')) {
      nextPatch.barcode = validateBarcodeInput(nextPatch.barcode);
    }
    if (env.dbMode === 'mongodb') {
      const doc = await Product.findOne(idFilter(id));
      if (!doc) throw notFound('Product not found');
      if (Object.prototype.hasOwnProperty.call(nextPatch, 'barcode') && !nextPatch.barcode) {
        const used = new Set((await Product.find({ barcode: { $gt: '' }, _id: { $ne: doc._id } })
          .select('barcode').lean()).map((item) => item.barcode));
        nextPatch.barcode = barcodeFromSeed(doc._id.toString() || doc.slug || doc.name, used);
      }
      if (nextPatch.barcode && await Product.exists({ barcode: nextPatch.barcode, _id: { $ne: doc._id } })) {
        throw new ApiError(409, 'A product with this barcode already exists');
      }
      doc.set(nextPatch);
      const updated = await doc.save();
      return productView(updated);
    }

    const record = memoryStore.products.find((p) => p.id === id || p.slug === id);
    if (!record) throw notFound('Product not found');
    if (Object.prototype.hasOwnProperty.call(nextPatch, 'barcode') && !nextPatch.barcode) {
      ensureMemoryBarcodes();
      nextPatch.barcode = barcodeFromSeed(record.id || record.slug || record.name,
        new Set(memoryStore.products.filter((product) => product.id !== record.id).map((product) => product.barcode)));
    }
    if (nextPatch.barcode) {
      ensureMemoryBarcodes();
      const clash = memoryStore.products.some((product) =>
        product.barcode === nextPatch.barcode && product.id !== record.id);
      if (clash) throw new ApiError(409, 'A product with this barcode already exists');
    }
    if (patch.slug && patch.slug !== record.slug) {
      const clash = memoryStore.products.find((p) => p.slug === patch.slug && p.id !== record.id);
      if (clash) throw new ApiError(409, 'A product with this slug already exists');
    }
    Object.assign(record, nextPatch);
    return productView(record);
  }
};
