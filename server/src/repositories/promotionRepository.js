import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import { Promotion } from '../models/Promotion.js';
import { memoryStore } from './memoryStore.js';
import { ApiError } from '../utils/ApiError.js';

const toDate = (value) => (value instanceof Date ? value.toISOString() : value);

const normalizePromotion = (doc) => {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  return { ...obj, id: String(obj._id ?? obj.id ?? obj.code) };
};

const sameRecord = (record, id) => record.id === id || record.code === id;

const normalizeCode = (code) => {
  if (typeof code !== 'string') return undefined;
  const trimmed = code.trim().toUpperCase();
  return trimmed || undefined;
};

const assertDateRange = (startDate, endDate) => {
  const start = startDate ? new Date(startDate) : null;
  const end = endDate ? new Date(endDate) : null;
  if (start && end && end < start) {
    throw new ApiError(400, 'End date must be on or after the start date', [
      { path: 'body.endDate', message: 'End date must be on or after the start date' }
    ]);
  }
};

const assertUniqueCode = (code, excludeId = null) => {
  if (!code) return;
  const existing = memoryStore.promotions.find(
    (p) => normalizeCode(p.code) === code && String(p.id) !== String(excludeId)
  );
  if (existing) throw new ApiError(409, 'A promotion with this code already exists');
};

export const promotionRepository = {
  async list() {
    if (env.dbMode === 'mongodb') {
      const docs = await Promotion.find().sort({ createdAt: -1 }).lean();
      return docs.map(normalizePromotion);
    }
    return memoryStore.promotions.map((p) => ({ ...p }));
  },

  async findByCode(code) {
    const normalized = normalizeCode(code);
    if (!normalized) return null;
    if (env.dbMode === 'mongodb') {
      const doc = await Promotion.findOne({ code: normalized }).lean();
      return doc ? normalizePromotion(doc) : null;
    }
    const record = memoryStore.promotions.find((p) => normalizeCode(p.code) === normalized);
    return record ? { ...record } : null;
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
    assertDateRange(data.startDate, data.endDate);
    const code = normalizeCode(data.code);
    if (env.dbMode !== 'mongodb') assertUniqueCode(code);
    const record = {
      id: data.id ?? code ?? randomUUID(),
      ...(code ? { code } : {}),
      title: data.title,
      description: data.description ?? '',
      discountType: data.discountType,
      value: data.value,
      minOrderValueGhs: data.minOrderValueGhs ?? 0,
      ...(data.usageLimit !== undefined ? { usageLimit: data.usageLimit } : {}),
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
    const nextPatch = { ...patch };
    if ('code' in nextPatch) nextPatch.code = normalizeCode(nextPatch.code);
    const clearUsageLimit = nextPatch.usageLimit === null;
    if (clearUsageLimit) delete nextPatch.usageLimit;
    const target = memoryStore.promotions.find((p) => sameRecord(p, id));
    if (env.dbMode !== 'mongodb' && 'code' in nextPatch) assertUniqueCode(nextPatch.code, target?.id);

    if (env.dbMode === 'mongodb') {
      const doc = await Promotion.findOne({ $or: [{ _id: id }, { code: id }] }).lean();
      if (!doc) return null;
      assertDateRange(nextPatch.startDate ?? doc.startDate, nextPatch.endDate ?? doc.endDate);
      const unset = {};
      if (clearUsageLimit) unset.usageLimit = '';
      if ('code' in nextPatch && !nextPatch.code) {
        delete nextPatch.code;
        unset.code = '';
      }
      const update = { $set: nextPatch };
      if (Object.keys(unset).length > 0) update.$unset = unset;
      const updated = await Promotion.findOneAndUpdate(
        { _id: doc._id },
        update,
        { new: true, runValidators: true }
      ).lean();
      return normalizePromotion(updated);
    }
    const record = memoryStore.promotions.find((p) => sameRecord(p, id));
    if (!record) return null;
    assertDateRange(nextPatch.startDate ?? record.startDate, nextPatch.endDate ?? record.endDate);
    Object.assign(record, nextPatch);
    if (record.code === undefined) delete record.code;
    if (clearUsageLimit) delete record.usageLimit;
    return { ...record };
  },

  async setActive(id, isActive) {
    if (env.dbMode === 'mongodb') {
      const updated = await Promotion.findOneAndUpdate(
        { $or: [{ _id: id }, { code: id }] },
        { $set: { isActive } },
        { new: true, runValidators: true }
      ).lean();
      return updated ? normalizePromotion(updated) : null;
    }
    const record = memoryStore.promotions.find((p) => sameRecord(p, id));
    if (!record) return null;
    record.isActive = isActive;
    return { ...record };
  },

  /** Active promotions within their date window. */
  async listActive() {
    const now = Date.now();
    const list = await this.list();
    return list.filter((p) =>
      p.isActive === true
      && new Date(p.startDate).getTime() <= now
      && new Date(p.endDate).getTime() >= now
    );
  }
};
