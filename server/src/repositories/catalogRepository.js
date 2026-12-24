import { env } from '../config/env.js';
import { Product } from '../models/Product.js';
import { memoryStore } from './memoryStore.js';

const normalize = (doc) => {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  return { ...obj, id: String(obj._id ?? obj.id) };
};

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
      .filter(
        (p) =>
          !term ||
          p.name.toLowerCase().includes(term) ||
          p.category.toLowerCase().includes(term)
      )
      .map(normalize);
  },

  async listCategories() {
    const products = await this.list();
    return [...new Set(products.map((p) => p.category))].sort();
  },

  async findById(id) {
    if (env.dbMode === 'mongodb') {
      const doc = await Product.findOne({ $or: [{ _id: id }, { slug: id }] }).lean();
      return doc ? normalize(doc) : null;
    }
    const product = memoryStore.products.find((p) => p.id === id || p.slug === id);
    return product ? normalize(product) : null;
  }
};
