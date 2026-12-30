import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { Order } from '../models/Order.js';
import { memoryStore } from './memoryStore.js';
import { notFound } from '../utils/ApiError.js';
import { inventoryRepository } from './inventoryRepository.js';
import { withOrderOperationLock } from './orderOperationLock.js';
import {
  applySession,
  getActiveMongoSession,
  sessionOptions
} from './transactionSession.js';
import { getActiveTransactionContext, isActiveTransactionContext } from './transactionContext.js';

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

function duplicateOrderNumberError(orderNumber) {
  const error = new Error(
    'E11000 duplicate key error collection: orders index: orderNumber_1'
  );
  error.code = 11000;
  error.keyPattern = { orderNumber: 1 };
  error.keyValue = { orderNumber };
  return error;
}

export const orderRepository = {
  async create(order) {
    if (env.dbMode === 'mongodb') {
      const session = getActiveMongoSession();
      const doc = session
        ? (await Order.create([order], { session }))[0]
        : await Order.create(order);
      return normalize(doc);
    }
    if (memoryStore.orders.some((item) => item.orderNumber === order.orderNumber)) {
      throw duplicateOrderNumberError(order.orderNumber);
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
      const doc = await applySession(query, getActiveMongoSession()).lean();
      return doc ? normalize(doc, { includePickupPin }) : null;
    }
    const record = memoryStore.orders.find((o) => o.orderNumber === orderNumber);
    return record ? normalize(record, { includePickupPin }) : null;
  },

  async list() {
    if (env.dbMode === 'mongodb') {
      const docs = await applySession(
        Order.find().sort({ createdAt: -1 }),
        getActiveMongoSession()
      ).lean();
      return docs.map(normalize);
    }
    return memoryStore.orders.map(normalize);
  },

  /**
   * Updates an order by its public order number. The patch is validated and saved.
   */
  async update(id, patch) {
    if (env.dbMode === 'mongodb') {
      const session = getActiveMongoSession();
      const query = Order.findOneAndUpdate(
        { orderNumber: id },
        { $set: patch, $inc: { stateVersion: 1 } },
        { new: true, runValidators: true, ...sessionOptions(session) }
      );
      const updated = await query.lean();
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
      record.stateVersion = (record.stateVersion || 0) + 1;
      return normalize(record);
   },

  async requestCancellationSnapshot({
    orderNumber, requestedBy, requestedAt, reason, note, _skipOrderLock = false
  }) {
    if (env.dbMode !== 'mongodb' && !_skipOrderLock && !isActiveTransactionContext(getActiveTransactionContext())) {
      return withOrderOperationLock(orderNumber, () => this.requestCancellationSnapshot({
        orderNumber, requestedBy, requestedAt, reason, note, _skipOrderLock: true
      }));
    }
    if (env.dbMode === 'mongodb') {
      const current = await applySession(Order.findOne({ orderNumber }), getActiveMongoSession()).lean();
      if (!current) throw notFound('Order not found');
      const requestVersion = (current.stateVersion || 0) + 1;
      const updated = await Order.findOneAndUpdate(
        {
          orderNumber,
          status: { $in: ['placed', 'confirmed', 'packing', 'payment_pending'] },
          'cancellation.status': { $nin: ['pending', 'approved'] },
          stateVersion: current.stateVersion || 0
        },
        {
          $set: {
            status: 'cancellation_requested',
            'cancellation.status': 'pending',
            'cancellation.reason': reason,
            'cancellation.note': note,
            'cancellation.requestedBy': requestedBy,
            'cancellation.requestedAt': requestedAt,
            'cancellation.previousLifecycleState': current.status,
            'cancellation.previousWarehouseStage': current.warehouse?.stage || 'new',
            'cancellation.previousRiderStatus': current.rider?.status || '',
            'cancellation.requestVersion': requestVersion
          },
          $inc: { stateVersion: 1 }
        },
        { new: true, runValidators: true }
      ).lean();
      return updated ? normalize(updated) : null;
    }

    const record = memoryStore.orders.find((item) => item.orderNumber === orderNumber);
    if (!record) throw notFound('Order not found');
    if (!['placed', 'confirmed', 'packing', 'payment_pending'].includes(record.status)
      || ['pending', 'approved'].includes(record.cancellation?.status)) return null;
    const previousLifecycleState = record.status;
    const requestVersion = (record.stateVersion || 0) + 1;
    record.status = 'cancellation_requested';
    record.cancellation = {
      ...(record.cancellation || {}),
      status: 'pending',
      reason,
      note,
      requestedBy,
      requestedAt,
      previousLifecycleState,
      previousWarehouseStage: record.warehouse?.stage || 'new',
      previousRiderStatus: record.rider?.status || '',
      requestVersion
    };
    record.stateVersion = requestVersion;
    record.updatedAt = new Date().toISOString();
    return normalize(record);
  },

  async rejectCancellationSnapshot({ orderNumber, requestVersion, patch, _skipOrderLock = false }) {
    if (env.dbMode !== 'mongodb' && !_skipOrderLock && !isActiveTransactionContext(getActiveTransactionContext())) {
      return withOrderOperationLock(orderNumber, () => this.rejectCancellationSnapshot({
        orderNumber, requestVersion, patch, _skipOrderLock: true
      }));
    }
    if (env.dbMode === 'mongodb') {
      const updated = await Order.findOneAndUpdate(
        {
          orderNumber,
          status: 'cancellation_requested',
          'cancellation.status': 'pending',
          stateVersion: requestVersion
        },
        { $set: patch, $inc: { stateVersion: 1 } },
        { new: true, runValidators: true, ...sessionOptions(getActiveMongoSession()) }
      ).lean();
      return updated ? normalize(updated) : null;
    }
    const record = memoryStore.orders.find((item) => item.orderNumber === orderNumber);
    if (!record
      || record.status !== 'cancellation_requested'
      || record.cancellation?.status !== 'pending'
      || record.stateVersion !== requestVersion) return null;
    for (const [key, value] of Object.entries(patch)) {
      const parts = key.split('.');
      let target = record;
      parts.slice(0, -1).forEach((part) => {
        target[part] = { ...(target[part] || {}) };
        target = target[part];
      });
      target[parts.at(-1)] = value;
    }
    record.stateVersion += 1;
    record.updatedAt = new Date().toISOString();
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
    patch = {},
    _skipOrderLock = false
  }) {
    if (env.dbMode !== 'mongodb') {
      if (!_skipOrderLock && !isActiveTransactionContext(getActiveTransactionContext())) {
        return withOrderOperationLock(orderNumber, () => this.finalizeCancellationWithInventory({
          orderNumber, items, filter, patch, _skipOrderLock: true
        }));
      }
      const record = memoryStore.orders.find((item) => item.orderNumber === orderNumber);
      if (!record) return null;
      const matches = Object.entries(filter).every(([key, expected]) => {
        const actual = key.split('.').reduce((value, part) => value?.[part], record);
        if (expected && typeof expected === 'object' && '$in' in expected) {
          return expected.$in.includes(actual);
        }
        return actual === expected || (expected === null && actual === undefined);
      });
      if (!matches || record.inventoryReleasedAt) return null;
      // Inside the memory transaction draft, concurrent approvals are serialized
      // and any thrown failure freezes/discards the entire draft.
      record.cancellation = { ...(record.cancellation || {}), status: 'approving' };
      await inventoryRepository.release(items, { strict: true });
      for (const [key, value] of Object.entries(patch)) {
        const parts = key.split('.');
        let target = record;
        parts.slice(0, -1).forEach((part) => { target[part] = { ...(target[part] || {}) }; target = target[part]; });
        target[parts.at(-1)] = value;
      }
      record.stateVersion = (record.stateVersion || 0) + 1;
      record.updatedAt = new Date().toISOString();
      return normalize(record);
    }

    const session = getActiveMongoSession();
    if (!session) throw new Error('Cancellation approval requires an active transaction session');
    const updated = await Order.findOneAndUpdate(
      {
        orderNumber,
        ...filter,
        inventoryReleasedAt: { $in: [null] }
      },
      { $set: patch, $inc: { stateVersion: 1 } },
      { new: true, runValidators: true, ...sessionOptions(session) }
    ).lean();

    if (!updated) return null;
    await inventoryRepository.release(items, { session, strict: true });
    return normalize(updated);
  }
};
