import { env } from '../config/env.js';
import { Product } from '../models/Product.js';
import { memoryStore } from './memoryStore.js';
import { productView } from '../utils/availability.js';
import { ApiError } from '../utils/ApiError.js';
import { badRequest, notFound } from '../utils/ApiError.js';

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

export const catalogRepository = {
  async list({ category, search } = {}) {
    if (env.dbMode === 'mongodb') {
      const filter = { isActive: true };
      if (category) filter.category = category;
      if (search) {
        filter.$or = [
          { name: { $regex: search, $options: 'i' } },
          { category: { $regex: search, $options: 'i' } }
        ];
      }
      const docs = await Product.find(filter).sort({ category: 1, name: 1 }).lean();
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
    if (env.dbMode === 'mongodb') {
      const doc = await Product.findOne(idFilter(id)).lean();
      return doc ? normalize(doc) : null;
    }
    const product = memoryStore.products.find((p) => p.id === id || p.slug === id);
    return product ? normalize(product) : null;
  },

  async findBySlug(slug) {
    if (env.dbMode === 'mongodb') {
      const doc = await Product.findOne({ slug }).lean();
      return doc ? productView(doc) : null;
    }
    const product = memoryStore.products.find((p) => p.slug === slug);
    return product ? productView(product) : null;
  },

  /**
   * Admin product list: all products (active and inactive), with search and category filters.
   */
  async listAdmin({ search, category } = {}) {
    if (env.dbMode === 'mongodb') {
      const filter = {};
      if (category) filter.category = category;
      if (search) {
        filter.$or = [
          { name: { $regex: search, $options: 'i' } },
          { category: { $regex: search, $options: 'i' } }
        ];
      }
      const docs = await Product.find(filter).sort({ category: 1, name: 1 }).lean();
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
      const doc = await Product.create(record);
      return productView(doc);
    }

    memoryStore.products.push(record);
    return productView(record);
  },

  async updateProduct(id, patch) {
    if (!patch || Object.keys(patch).length === 0) {
      throw badRequest('At least one field is required');
    }
    if (env.dbMode === 'mongodb') {
      const doc = await Product.findOne(idFilter(id));
      if (!doc) throw notFound('Product not found');
      doc.set(patch);
      const updated = await doc.save();
      return productView(updated);
    }

    const record = memoryStore.products.find((p) => p.id === id || p.slug === id);
    if (!record) throw notFound('Product not found');
    if (patch.slug && patch.slug !== record.slug) {
      const clash = memoryStore.products.find((p) => p.slug === patch.slug && p.id !== record.id);
      if (clash) throw new ApiError(409, 'A product with this slug already exists');
    }
    Object.assign(record, patch);
    return productView(record);
  }
};
