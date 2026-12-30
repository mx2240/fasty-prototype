import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import { Promotion } from '../models/Promotion.js';
import { memoryStore } from './memoryStore.js';
import { ApiError, badRequest } from '../utils/ApiError.js';
import {
  applySession,
  getActiveMongoSession,
  sessionOptions
} from './transactionSession.js';

const isObjectId = (value) => /^[a-f\d]{24}$/i.test(String(value));
const toDate = (value) => (value instanceof Date ? value.toISOString() : value);

const normalizePromotion = (doc) => {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  return {
    ...obj,
    usageCount: Number.isFinite(Number(obj.usageCount)) ? Number(obj.usageCount) : 0,
    id: String(obj._id ?? obj.id ?? obj.code)
  };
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

function identityFilter(id) {
  const normalized = normalizeCode(String(id ?? ''));
  if (isObjectId(id)) {
    return {
      $or: [{ _id: id }, ...(normalized ? [{ code: normalized }] : [])]
    };
  }
  return { code: normalized };
}

function promotionAvailabilityError(promotion, now = new Date()) {
  if (!promotion) return badRequest('This promo code is not valid.');
  if (!promotion.isActive) return badRequest('This promo code is not active.');
  const start = new Date(promotion.startDate).getTime();
  const end = new Date(promotion.endDate).getTime();
  const current = now.getTime();
  if (Number.isFinite(start) && current < start) {
    return badRequest('This promo code is not active yet.');
  }
  if (Number.isFinite(end) && current > end) {
    return badRequest('This promo code has expired.');
  }
  if (typeof promotion.usageLimit === 'number'
    && Number(promotion.usageCount || 0) >= promotion.usageLimit) {
    return badRequest('This promo code has reached its usage limit.');
  }
  return badRequest('This promo code is not available.');
}

export const promotionRepository = {
  async list() {
    if (env.dbMode === 'mongodb') {
      const docs = await applySession(
        Promotion.find().sort({ createdAt: -1 }),
        getActiveMongoSession()
      ).lean();
      return docs.map(normalizePromotion);
    }
    return memoryStore.promotions.map(normalizePromotion);
  },

  async findByCode(code) {
    const normalized = normalizeCode(code);
    if (!normalized) return null;
    if (env.dbMode === 'mongodb') {
      const doc = await applySession(
        Promotion.findOne({ code: normalized }),
        getActiveMongoSession()
      ).lean();
      return doc ? normalizePromotion(doc) : null;
    }
    const record = memoryStore.promotions.find((p) => normalizeCode(p.code) === normalized);
    return record ? normalizePromotion(record) : null;
  },

  async findById(id) {
    if (env.dbMode === 'mongodb') {
      const doc = await applySession(
        Promotion.findOne(identityFilter(id)),
        getActiveMongoSession()
      ).lean();
      return doc ? normalizePromotion(doc) : null;
    }
    const record = memoryStore.promotions.find((p) => sameRecord(p, id));
    return record ? normalizePromotion(record) : null;
  },

  async create(input) {
    const data = { ...input };
    assertDateRange(data.startDate, data.endDate);
    const code = normalizeCode(data.code);
    if (env.dbMode !== 'mongodb') assertUniqueCode(code);
    const record = {
      ...(data.id !== undefined ? { id: data.id } : {}),
      ...(code ? { code } : {}),
      title: data.title,
      description: data.description ?? '',
      discountType: data.discountType,
      value: data.value,
      minOrderValueGhs: data.minOrderValueGhs ?? 0,
      ...(data.usageLimit !== undefined ? { usageLimit: data.usageLimit } : {}),
      usageCount: Number.isFinite(Number(data.usageCount)) ? Number(data.usageCount) : 0,
      categories: data.categories ?? [],
      productIds: data.productIds ?? [],
      startDate: toDate(data.startDate),
      endDate: toDate(data.endDate),
      isActive: data.isActive ?? false
    };

    if (env.dbMode === 'mongodb') {
      const session = getActiveMongoSession();
      const doc = session
        ? (await Promotion.create([record], { session }))[0]
        : await Promotion.create(record);
      return normalizePromotion(doc);
    }
    if (record.id === undefined) record.id = code ?? randomUUID();
    memoryStore.promotions.push(record);
    return normalizePromotion(record);
  },

  async update(id, patch) {
    const nextPatch = { ...patch };
    if ('code' in nextPatch) nextPatch.code = normalizeCode(nextPatch.code);
    const clearUsageLimit = nextPatch.usageLimit === null;
    if (clearUsageLimit) delete nextPatch.usageLimit;
    const target = memoryStore.promotions.find((p) => sameRecord(p, id));
    if (env.dbMode !== 'mongodb' && 'code' in nextPatch) assertUniqueCode(nextPatch.code, target?.id);

    if (env.dbMode === 'mongodb') {
      const session = getActiveMongoSession();
      const doc = await applySession(
        Promotion.findOne(identityFilter(id)),
        session
      ).lean();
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
        { new: true, runValidators: true, ...sessionOptions(session) }
      ).lean();
      return updated ? normalizePromotion(updated) : null;
    }
    const record = memoryStore.promotions.find((p) => sameRecord(p, id));
    if (!record) return null;
    assertDateRange(nextPatch.startDate ?? record.startDate, nextPatch.endDate ?? record.endDate);
    Object.assign(record, nextPatch);
    if (record.code === undefined) delete record.code;
    if (clearUsageLimit) delete record.usageLimit;
    return normalizePromotion(record);
  },

  async setActive(id, isActive) {
    if (env.dbMode === 'mongodb') {
      const session = getActiveMongoSession();
      const updated = await Promotion.findOneAndUpdate(
        identityFilter(id),
        { $set: { isActive } },
        { new: true, runValidators: true, ...sessionOptions(session) }
      ).lean();
      return updated ? normalizePromotion(updated) : null;
    }
    const record = memoryStore.promotions.find((p) => sameRecord(p, id));
    if (!record) return null;
    record.isActive = isActive;
    return normalizePromotion(record);
  },

  /**
   * Atomically consumes one promotion use. The active, date-window and usage
   * limit predicates are evaluated in the same update/transaction context so
   * concurrent checkouts cannot exceed usageLimit.
   */
  async incrementUsage(id, { now = new Date() } = {}) {
    const current = now instanceof Date ? now : new Date(now);
    if (env.dbMode === 'mongodb') {
      const session = getActiveMongoSession();
      const updated = await Promotion.findOneAndUpdate(
        {
          ...identityFilter(id),
          isActive: true,
          startDate: { $lte: current },
          endDate: { $gte: current },
          $expr: {
            $lt: [
              { $ifNull: ['$usageCount', 0] },
              { $ifNull: ['$usageLimit', Number.MAX_SAFE_INTEGER] }
            ]
          }
        },
        { $inc: { usageCount: 1 } },
        { new: true, runValidators: true, ...sessionOptions(session) }
      ).lean();
      if (updated) return normalizePromotion(updated);
      const existing = await applySession(
        Promotion.findOne(identityFilter(id)),
        session
      ).lean();
      throw promotionAvailabilityError(existing ? normalizePromotion(existing) : null, current);
    }

    const record = memoryStore.promotions.find((p) => sameRecord(p, id));
    const normalized = record ? normalizePromotion(record) : null;
    if (!normalized
      || normalized.isActive !== true
      || !Number.isFinite(new Date(normalized.startDate).getTime())
      || current.getTime() < new Date(normalized.startDate).getTime()
      || !Number.isFinite(new Date(normalized.endDate).getTime())
      || current.getTime() > new Date(normalized.endDate).getTime()
      || (typeof normalized.usageLimit === 'number'
        && Number(normalized.usageCount || 0) >= normalized.usageLimit)) {
      throw promotionAvailabilityError(normalized, current);
    }
    record.usageCount = Number(record.usageCount || 0) + 1;
    return normalizePromotion(record);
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
