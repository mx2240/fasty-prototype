import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import { CheckoutIdempotency } from '../models/CheckoutIdempotency.js';
import { memoryStore } from './memoryStore.js';
import { applySession, getActiveMongoSession } from './transactionSession.js';

const normalizeKey = (value) => String(value ?? '').trim();

const normalize = (doc, { includeHash = true } = {}) => {
  const obj = typeof doc?.toObject === 'function'
    ? doc.toObject({ transform: false })
    : { ...doc };
  const { _id, __v, ...rest } = obj;
  const result = {
    ...rest,
    id: String(_id ?? obj.id ?? `${rest.customerId}:${rest.idempotencyKey}`)
  };
  if (!includeHash) delete result.requestPayloadHash;
  return result;
};

function duplicateCheckoutKeyError(record) {
  const error = new Error(
    'E11000 duplicate key error collection: checkout_idempotency index: unique_checkout_idempotency'
  );
  error.code = 11000;
  error.keyPattern = { customerId: 1, idempotencyKey: 1 };
  error.keyValue = {
    customerId: record.customerId,
    idempotencyKey: record.idempotencyKey
  };
  return error;
}

export const checkoutIdempotencyRepository = {
  async findByCustomerAndKey(customerIdOrFilter, maybeKey) {
    const customerId = typeof customerIdOrFilter === 'object'
      ? customerIdOrFilter?.customerId
      : customerIdOrFilter;
    const idempotencyKey = typeof customerIdOrFilter === 'object'
      ? customerIdOrFilter?.idempotencyKey
      : maybeKey;
    const key = normalizeKey(idempotencyKey);
    if (!customerId || !key) return null;
    if (env.dbMode === 'mongodb') {
      const query = CheckoutIdempotency.findOne({ customerId, idempotencyKey: key })
        .select('+requestPayloadHash');
      const doc = await applySession(query, getActiveMongoSession()).lean();
      return doc ? normalize(doc) : null;
    }
    const record = memoryStore.checkoutIdempotency.find(
      (item) => item.customerId === customerId && item.idempotencyKey === key
    );
    return record ? normalize(record) : null;
  },

  async findByIdempotencyKey(filter, maybeKey) {
    return this.findByCustomerAndKey(filter, maybeKey);
  },

  async create(record) {
    const data = {
      ...record,
      customerId: String(record.customerId ?? '').trim(),
      idempotencyKey: normalizeKey(record.idempotencyKey),
      orderNumber: String(record.orderNumber ?? '').trim(),
      requestHashVersion: Number(record.requestHashVersion ?? 1)
    };
    if (env.dbMode === 'mongodb') {
      const session = getActiveMongoSession();
      const doc = session
        ? (await CheckoutIdempotency.create([data], { session }))[0]
        : await CheckoutIdempotency.create(data);
      return normalize(doc, { includeHash: false });
    }

    if (memoryStore.checkoutIdempotency.some(
      (item) => item.customerId === data.customerId
        && item.idempotencyKey === data.idempotencyKey
    )) {
      throw duplicateCheckoutKeyError(data);
    }

    const now = new Date().toISOString();
    const stored = {
      ...data,
      id: data.id ?? `chkidem-${randomUUID()}`,
      createdAt: now,
      updatedAt: now
    };
    memoryStore.checkoutIdempotency.push(stored);
    return normalize(stored, { includeHash: false });
  }
};
