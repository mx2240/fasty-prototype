import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import { Banner } from '../models/Banner.js';
import { memoryStore } from './memoryStore.js';
import { ApiError } from '../utils/ApiError.js';

const normalizeBanner = (doc) => {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  return { ...obj, id: String(obj._id ?? obj.id ?? obj.title) };
};

const sameRecord = (record, id) => record.id === id || record.title === id;

const assertDateRange = (startDate, endDate) => {
  const start = startDate ? new Date(startDate) : null;
  const end = endDate ? new Date(endDate) : null;
  if (start && end && end < start) {
    throw new ApiError(400, 'End date must be on or after the start date', [
      { path: 'body.endDate', message: 'End date must be on or after the start date' }
    ]);
  }
};

export const bannerRepository = {
  async list() {
    if (env.dbMode === 'mongodb') {
      const docs = await Banner.find().sort({ order: 1, createdAt: -1 }).lean();
      return docs.map(normalizeBanner);
    }
    return memoryStore.banners.map((b) => ({ ...b }));
  },

  async findById(id) {
    if (env.dbMode === 'mongodb') {
      const doc = await Banner.findOne({ $or: [{ _id: id }, { title: id }] }).lean();
      return doc ? normalizeBanner(doc) : null;
    }
    const record = memoryStore.banners.find((b) => sameRecord(b, id));
    return record ? { ...record } : null;
  },

  async create(input) {
    const data = { ...input };
    assertDateRange(data.startDate, data.endDate);
    const record = {
      id: data.id ?? randomUUID(),
      title: data.title,
      description: data.description ?? '',
      image: data.image ?? '',
      ctaText: data.ctaText ?? '',
      destination: data.destination ?? '',
      startDate: data.startDate instanceof Date ? data.startDate.toISOString() : data.startDate,
      endDate: data.endDate instanceof Date ? data.endDate.toISOString() : data.endDate,
      isActive: data.isActive ?? false,
      order: data.order ?? 0
    };

    if (env.dbMode === 'mongodb') {
      const doc = await Banner.create(record);
      return normalizeBanner(doc);
    }
    memoryStore.banners.push(record);
    return { ...record };
  },

  async update(id, patch) {
    if (env.dbMode === 'mongodb') {
      const doc = await Banner.findOne({ $or: [{ _id: id }, { title: id }] }).lean();
      if (!doc) return null;
      assertDateRange(patch.startDate ?? doc.startDate, patch.endDate ?? doc.endDate);
      const updated = await Banner.findOneAndUpdate(
        { _id: doc._id },
        { $set: patch },
        { new: true, runValidators: true }
      ).lean();
      return normalizeBanner(updated);
    }
    const record = memoryStore.banners.find((b) => sameRecord(b, id));
    if (!record) return null;
    assertDateRange(patch.startDate ?? record.startDate, patch.endDate ?? record.endDate);
    Object.assign(record, patch);
    return { ...record };
  },

  async setActive(id, isActive) {
    if (env.dbMode === 'mongodb') {
      const updated = await Banner.findOneAndUpdate(
        { $or: [{ _id: id }, { title: id }] },
        { $set: { isActive } },
        { new: true, runValidators: true }
      ).lean();
      return updated ? normalizeBanner(updated) : null;
    }
    const record = memoryStore.banners.find((b) => sameRecord(b, id));
    if (!record) return null;
    record.isActive = isActive;
    return { ...record };
  },

  /** Active banners that have not expired yet. */
  async listActive() {
    const now = Date.now();
    const list = await this.list();
    return list
      .filter((b) => b.isActive === true && new Date(b.startDate).getTime() <= now && new Date(b.endDate).getTime() >= now)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }
};
