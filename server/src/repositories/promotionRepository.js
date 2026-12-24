import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import { Promotion } from '../models/Promotion.js';
import { memoryStore } from './memoryStore.js';

const toDate = (value) => (value instanceof Date ? value.toISOString() : value);

const normalizePromotion = (doc) => {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  return { ...obj, id: String(obj._id ?? obj.id ?? obj.code) };
};

const sameRecord = (record, id) => record.id === id || record.code === id;

export const promotionRepository = {
  async list() {
    if (env.dbMode === 'mongodb') {
      const docs = await Promotion.find().sort({ createdAt: -1 }).lean();
      return docs.map(normalizePromotion);
    }
    return memoryStore.promotions.map((p) => ({ ...p }));
  },

  async findById(id) {
    if (env.dbMode === 'mongodb') {
      const doc = await Promotion.findOne({ $or: [{ _id: id }, { code: id }] }).lean();
      return doc ? normalizePromotion(doc) : null;
    }
    const record = memoryStore.promotions.find((p) => sameRecord(p, id));
    return record ? { ...record } : null;
  },

  async create(input) {
    const data = { ...input };
    const record = {
      id: data.id ?? data.code ?? randomUUID(),
      code: data.code,
      title: data.title,
      description: data.description ?? '',
      discountType: data.discountType,
      value: data.value,
      minOrderValueGhs: data.minOrderValueGhs ?? 0,
      categories: data.categories ?? [],
      productIds: data.productIds ?? [],
      startDate: toDate(data.startDate),
      endDate: toDate(data.endDate),
      isActive: data.isActive ?? false
    };

    if (env.dbMode === 'mongodb') {
      const doc = await Promotion.create(record);
      return normalizePromotion(doc);
    }
    memoryStore.promotions.push(record);
    return { ...record };
  },

  async update(id, patch) {
    if (env.dbMode === 'mongodb') {
      const doc = await Promotion.findOne({ $or: [{ _id: id }, { code: id }] });
      if (!doc) return null;
      const updated = await Promotion.findById(doc._id).set(patch).save();
      return normalizePromotion(updated);
    }
    const record = memoryStore.promotions.find((p) => sameRecord(p, id));
    if (!record) return null;
    Object.assign(record, patch);
    return { ...record };
  },

  async setActive(id, isActive) {
    if (env.dbMode === 'mongodb') {
      const doc = await Promotion.findOne({ $or: [{ _id: id }, { code: id }] });
      if (!doc) return null;
      const updated = await Promotion.findById(doc._id).set({ isActive }).save();
      return normalizePromotion(updated);
    }
    const record = memoryStore.promotions.find((p) => sameRecord(p, id));
    if (!record) return null;
    record.isActive = isActive;
    return { ...record };
  },

  /** Active promotions that have not expired yet. */
  async listActive() {
    const now = Date.now();
    const list = await this.list();
    return list.filter((p) => p.isActive === true && new Date(p.endDate).getTime() >= now);
  }
};
