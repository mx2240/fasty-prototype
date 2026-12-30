import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import { Order } from '../models/Order.js';
import { PaymentAttempt } from '../models/PaymentAttempt.js';
import { memoryStore } from './memoryStore.js';
import { inventoryRepository } from './inventoryRepository.js';
import { forbidden, notFound } from '../utils/ApiError.js';
import { hasActivePaymentReservation } from '../utils/paymentCompatibility.js';
import { withOrderOperationLock } from './orderOperationLock.js';

const TERMINAL_ATTEMPTS = new Set([
  'simulated_paid', 'simulated_failed', 'verified_success', 'verified_failure',
  'refunded', 'cod_collected'
]);
const CONFIRMABLE_ORDER_STATES = new Set(['created', 'placed', 'payment_pending']);
const FAILURE_ORDER_STATES = new Set(['created', 'placed', 'payment_pending']);
const PAID_PAYMENT_STATES = new Set(['simulated_paid', 'verified_success', 'cod_collected']);

function paymentError(code, message, statusCode = 409) {
  const error = new Error(message);
  error.name = 'PaymentRepositoryError';
  error.code = code;
  error.statusCode = statusCode;
  return error;
}

function clone(value) {
  return value === undefined ? value : JSON.parse(JSON.stringify(value));
}

function plain(doc) {
  const value = typeof doc?.toObject === 'function' ? doc.toObject() : clone(doc);
  if (!value) return null;
  const { _id, __v, requestPayloadHash: _hash, ...result } = value;
  return { ...result, id: String(_id ?? value.id ?? value.attemptId) };
}

function rawAttempt(doc) {
  return typeof doc?.toObject === 'function' ? doc.toObject() : doc;
}

function orderItems(order) {
  return (order.items || []).map((item) => ({
    productId: item.productId,
    quantity: item.quantity,
    name: item.name
  }));
}

function withOrderLock(orderNumber, work) {
  return withOrderOperationLock(orderNumber, work);
}

function ownership(order, customerId) {
  if (!order) throw notFound('Order reference not found');
  if (order.customerId !== customerId) throw forbidden('You can only access your own payment');
}

function checkAttemptOwner(attempt, orderNumber, customerId) {
  if (!attempt) throw notFound('Payment attempt not found');
  if (attempt.orderNumber !== orderNumber || attempt.customerId !== customerId) {
    throw forbidden('You can only access your own payment');
  }
}

function rejectAlreadyPaidOrder(order) {
  if (PAID_PAYMENT_STATES.has(order?.payment?.status)) {
    throw paymentError('ORDER_ALREADY_PAID', 'This order has already been paid');
  }
}

function checkExpectedOrder(order, expectedStateVersion, allowedStates) {
  if (expectedStateVersion !== undefined
    && Number(order.stateVersion || 0) !== Number(expectedStateVersion)) {
    throw paymentError('STALE_ATTEMPT', 'The order state has changed');
  }
  if (order.cancellation?.status === 'pending' || order.status === 'cancellation_requested') {
    throw paymentError('CANCELLATION_PENDING', 'Payment cannot transition while cancellation is pending');
  }
  if (!allowedStates.has(order.status)) {
    throw paymentError('INVALID_ORDER_STATE', 'The order is not eligible for this payment transition');
  }
}

const hasReleasableReservation = hasActivePaymentReservation;

async function releaseReservation(order, options = {}) {
  if (!hasReleasableReservation(order)) {
    throw paymentError('RESERVATION_UNAVAILABLE', 'The order does not have an active inventory reservation');
  }
  try {
    await inventoryRepository.release(orderItems(order), { ...options, strict: true });
  } catch (error) {
    if (error?.code === 'INSUFFICIENT_RESERVED_STOCK'
      || /Unable to release inventory/.test(error?.message || '')) {
      throw paymentError('INSUFFICIENT_RESERVED_STOCK', 'Reserved inventory is insufficient to release');
    }
    throw error;
  }
}

async function findMemoryOrder(orderNumber) {
  return memoryStore.orders.find((item) => item.orderNumber === orderNumber) || null;
}

function findMemoryAttempt(attemptId) {
  return memoryStore.paymentAttempts.find((item) => item.attemptId === attemptId) || null;
}

async function createMemoryAttempt(data) {
  const order = await findMemoryOrder(data.orderNumber);
  ownership(order, data.customerId);
  const existing = memoryStore.paymentAttempts.find((item) => (
    item.orderNumber === data.orderNumber
    && item.customerId === data.customerId
    && item.idempotencyKey === data.idempotencyKey
  ));
  if (existing) {
    if (existing.requestPayloadHash !== data.requestPayloadHash) {
      throw paymentError('IDEMPOTENCY_PAYLOAD_MISMATCH', 'The idempotency key was used with a different payload');
    }
    return plain(existing);
  }
  rejectAlreadyPaidOrder(order);
  if (memoryStore.paymentAttempts.some((item) => item.attemptId === data.attemptId)) {
    throw paymentError('DUPLICATE_ATTEMPT_ID', 'The payment attempt ID already exists');
  }
  if (memoryStore.paymentAttempts.some((item) => item.paymentReference === data.paymentReference)) {
    throw paymentError('DUPLICATE_PAYMENT_REFERENCE', 'The payment reference already exists');
  }
  const old = memoryStore.paymentAttempts.find((item) => (
    item.orderNumber === data.orderNumber && item.isCurrent
  ));
  if (old && old.status !== 'simulated_pending') {
    throw paymentError('DUPLICATE_CURRENT_ATTEMPT', 'The order already has a terminal current payment attempt');
  }
  if (old) {
    Object.assign(old, {
      status: 'simulated_failed',
      completedAt: new Date().toISOString(),
      failureReason: 'superseded',
      isCurrent: false,
      supersededAt: new Date().toISOString(),
      supersededByAttemptId: data.attemptId
    });
  }
  const attempt = {
    ...clone(data),
    currency: data.currency || 'GHS',
    status: 'simulated_pending',
    isCurrent: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  memoryStore.paymentAttempts.push(attempt);
  return plain(attempt);
}

export const paymentRepository = {
  async createAttempt(input) {
    const data = {
      ...input,
      attemptId: input.attemptId || `payatt-${randomUUID()}`,
      paymentReference: input.paymentReference || `SIM-${randomUUID()}`,
      status: 'simulated_pending',
      isCurrent: true
    };
    return withOrderLock(data.orderNumber, async () => {
      if (env.dbMode !== 'mongodb') return createMemoryAttempt(data);
      const order = await Order.findOne({ orderNumber: data.orderNumber }).lean();
      ownership(order, data.customerId);
      const existing = await PaymentAttempt.findOne({
        orderNumber: data.orderNumber,
        customerId: data.customerId,
        idempotencyKey: data.idempotencyKey
      }).select('+requestPayloadHash').lean();
      if (existing) {
        if (existing.requestPayloadHash !== data.requestPayloadHash) {
          throw paymentError('IDEMPOTENCY_PAYLOAD_MISMATCH', 'The idempotency key was used with a different payload');
        }
        return plain(existing);
      }
      rejectAlreadyPaidOrder(order);

      const session = await mongoose.startSession();
      try {
        let result;
        await session.withTransaction(async () => {
          const current = await PaymentAttempt.findOne({
            orderNumber: data.orderNumber,
            isCurrent: true
          }).session(session).lean();
          if (current && current.status !== 'simulated_pending') {
            throw paymentError('DUPLICATE_CURRENT_ATTEMPT', 'The order already has a terminal current payment attempt');
          }
          if (current) {
            await PaymentAttempt.updateOne(
              { _id: current._id, isCurrent: true, status: 'simulated_pending' },
              {
                $set: {
                  status: 'simulated_failed',
                  completedAt: new Date(),
                  failureReason: 'superseded',
                  isCurrent: false,
                  supersededAt: new Date(),
                  supersededByAttemptId: data.attemptId
                }
              },
              { session, runValidators: true }
            );
          }
          const created = await PaymentAttempt.create([data], { session });
          result = plain(created[0]);
        });
        return result;
      } catch (error) {
        if (error?.code === 11000) {
          const replay = await PaymentAttempt.findOne({
            orderNumber: data.orderNumber,
            customerId: data.customerId,
            idempotencyKey: data.idempotencyKey
          }).select('+requestPayloadHash').lean();
          if (replay) {
            if (replay.requestPayloadHash !== data.requestPayloadHash) {
              throw paymentError('IDEMPOTENCY_PAYLOAD_MISMATCH', 'The idempotency key was used with a different payload');
            }
            return plain(replay);
          }
          throw paymentError('DUPLICATE_CURRENT_ATTEMPT', 'The order already has a current payment attempt');
        }
        throw error;
      } finally {
        await session.endSession();
      }
    });
  },

  async findByAttemptId(attemptId, { customerId } = {}) {
    const attempt = env.dbMode === 'mongodb'
      ? await PaymentAttempt.findOne({ attemptId }).select('+requestPayloadHash').lean()
      : findMemoryAttempt(attemptId);
    if (!attempt) return null;
    if (customerId && attempt.customerId !== customerId) return null;
    return plain(attempt);
  },

  async findByOrderNumberAndCustomer(orderNumber, customerId) {
    if (env.dbMode === 'mongodb') {
      const docs = await PaymentAttempt.find({ orderNumber, customerId })
        .select('+requestPayloadHash').sort({ createdAt: -1 }).lean();
      return docs.map(plain);
    }
    return memoryStore.paymentAttempts
      .filter((item) => item.orderNumber === orderNumber && item.customerId === customerId)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).map(plain);
  },

  async findByIdempotencyKey({ orderNumber, customerId, idempotencyKey }) {
    const attempt = env.dbMode === 'mongodb'
      ? await PaymentAttempt.findOne({ orderNumber, customerId, idempotencyKey }).lean()
      : memoryStore.paymentAttempts.find((item) => (
        item.orderNumber === orderNumber
        && item.customerId === customerId
        && item.idempotencyKey === idempotencyKey
      ));
    return attempt ? plain(attempt) : null;
  },

  async findCurrentAttempt(orderNumber, customerId) {
    const attempt = env.dbMode === 'mongodb'
      ? await PaymentAttempt.findOne({ orderNumber, customerId, isCurrent: true })
        .select('+requestPayloadHash').lean()
      : memoryStore.paymentAttempts.find((item) => (
        item.orderNumber === orderNumber && item.customerId === customerId && item.isCurrent
      ));
    return attempt ? plain(attempt) : null;
  },

  async claimCurrentAttempt({ orderNumber, customerId, attemptId }) {
    return withOrderLock(orderNumber, async () => {
      const attempt = env.dbMode === 'mongodb'
        ? await PaymentAttempt.findOne({ attemptId }).select('+requestPayloadHash').lean()
        : findMemoryAttempt(attemptId);
      checkAttemptOwner(attempt, orderNumber, customerId);
      if (attempt.status !== 'simulated_pending') {
        throw paymentError('STALE_ATTEMPT', 'Only a pending attempt can become current');
      }
      if (attempt.isCurrent) return plain(attempt);
      if (attempt.supersededByAttemptId) {
        throw paymentError('STALE_ATTEMPT', 'The payment attempt was superseded');
      }
      if (env.dbMode !== 'mongodb') {
        const current = memoryStore.paymentAttempts.find((item) => item.orderNumber === orderNumber && item.isCurrent);
        if (current && current.attemptId !== attemptId) {
          if (current.status !== 'simulated_pending') {
            throw paymentError('DUPLICATE_CURRENT_ATTEMPT', 'The order already has a terminal current payment attempt');
          }
          Object.assign(current, {
            status: 'simulated_failed', completedAt: new Date().toISOString(),
            failureReason: 'superseded', isCurrent: false,
            supersededAt: new Date().toISOString(), supersededByAttemptId: attemptId
          });
        }
        attempt.isCurrent = true;
        return plain(attempt);
      }
      const session = await mongoose.startSession();
      try {
        let result;
        await session.withTransaction(async () => {
          const current = await PaymentAttempt.findOne({ orderNumber, isCurrent: true }).session(session);
          if (current && current.attemptId !== attemptId) {
            if (current.status !== 'simulated_pending') {
              throw paymentError('DUPLICATE_CURRENT_ATTEMPT', 'The order already has a terminal current payment attempt');
            }
            await PaymentAttempt.updateOne(
              { _id: current._id, isCurrent: true, status: 'simulated_pending' },
              { $set: {
                status: 'simulated_failed', completedAt: new Date(), failureReason: 'superseded',
                isCurrent: false, supersededAt: new Date(), supersededByAttemptId: attemptId
              } },
              { session, runValidators: true }
            );
          }
          const updated = await PaymentAttempt.findOneAndUpdate(
            { attemptId, orderNumber, customerId, isCurrent: false, status: 'simulated_pending', supersededByAttemptId: '' },
            { $set: { isCurrent: true } },
            { new: true, session, runValidators: true }
          ).select('+requestPayloadHash').lean();
          if (!updated) throw paymentError('STALE_ATTEMPT', 'The payment attempt is no longer claimable');
          result = plain(updated);
        });
        return result;
      } finally {
        await session.endSession();
      }
    });
  },

  async confirmPayment({ orderNumber, customerId, attemptId, expectedStateVersion }) {
    return withOrderLock(orderNumber, async () => {
      if (env.dbMode !== 'mongodb') {
        const order = await findMemoryOrder(orderNumber);
        ownership(order, customerId);
        checkExpectedOrder(order, expectedStateVersion, CONFIRMABLE_ORDER_STATES);
        const attempt = findMemoryAttempt(attemptId);
        checkAttemptOwner(attempt, orderNumber, customerId);
        if (!attempt.isCurrent) throw paymentError('NON_CURRENT_ATTEMPT', 'The payment attempt is not current');
        if (attempt.status !== 'simulated_pending') throw paymentError('STALE_ATTEMPT', 'The payment attempt is no longer eligible');
        if (!hasReleasableReservation(order)) throw paymentError('RESERVATION_UNAVAILABLE', 'The order does not have an active inventory reservation');
        const before = clone({ order, attempt });
        try {
          Object.assign(attempt, { status: 'simulated_paid', completedAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
          Object.assign(order, {
            status: 'confirmed',
            stateVersion: Number(order.stateVersion || 0) + 1,
            payment: { ...(order.payment || {}), method: attempt.paymentMethod, status: 'simulated_paid', reference: attempt.paymentReference, currentAttemptId: attempt.attemptId, attemptedAt: new Date().toISOString(), lastOutcome: 'success' },
            updatedAt: new Date().toISOString()
          });
          return { order: clone(order), attempt: plain(attempt) };
        } catch (error) {
          Object.assign(order, before.order);
          Object.assign(attempt, before.attempt);
          throw error;
        }
      }
      const session = await mongoose.startSession();
      try {
        let result;
        await session.withTransaction(async () => {
          const order = await Order.findOne({ orderNumber, customerId }).session(session).lean();
          ownership(order, customerId);
          checkExpectedOrder(order, expectedStateVersion, CONFIRMABLE_ORDER_STATES);
          if (!hasReleasableReservation(order)) throw paymentError('RESERVATION_UNAVAILABLE', 'The order does not have an active inventory reservation');
          const attempt = await PaymentAttempt.findOne({ attemptId, orderNumber, customerId }).session(session).lean();
          checkAttemptOwner(attempt, orderNumber, customerId);
          if (!attempt.isCurrent) throw paymentError('NON_CURRENT_ATTEMPT', 'The payment attempt is not current');
          if (attempt.status !== 'simulated_pending') throw paymentError('STALE_ATTEMPT', 'The payment attempt is no longer eligible');
          const updatedAttempt = await PaymentAttempt.findOneAndUpdate(
            { _id: attempt._id, isCurrent: true, status: 'simulated_pending' },
            { $set: { status: 'simulated_paid', completedAt: new Date() } },
            { new: true, session, runValidators: true }
          ).lean();
          const updatedOrder = await Order.findOneAndUpdate(
            { _id: order._id, customerId, stateVersion: order.stateVersion, status: { $in: [...CONFIRMABLE_ORDER_STATES] }, 'cancellation.status': { $nin: ['pending', 'approved'] } },
            { $set: { status: 'confirmed', 'payment.method': attempt.paymentMethod, 'payment.status': 'simulated_paid', 'payment.reference': attempt.paymentReference, 'payment.currentAttemptId': attempt.attemptId, 'payment.attemptedAt': new Date(), 'payment.lastOutcome': 'success' }, $inc: { stateVersion: 1 } },
            { new: true, session, runValidators: true }
          ).lean();
          if (!updatedAttempt || !updatedOrder) throw paymentError('STALE_ATTEMPT', 'The order changed during payment confirmation');
          result = { order: updatedOrder, attempt: plain(updatedAttempt) };
        });
        return result;
      } finally {
        await session.endSession();
      }
    });
  },

  async failPayment({ orderNumber, customerId, attemptId, expectedStateVersion, failureReason = 'payment_failed' }) {
    return withOrderLock(orderNumber, async () => {
      if (env.dbMode !== 'mongodb') {
        const order = await findMemoryOrder(orderNumber);
        ownership(order, customerId);
        checkExpectedOrder(order, expectedStateVersion, FAILURE_ORDER_STATES);
        const attempt = findMemoryAttempt(attemptId);
        checkAttemptOwner(attempt, orderNumber, customerId);
        if (!attempt.isCurrent) throw paymentError('NON_CURRENT_ATTEMPT', 'The payment attempt is not current');
        if (attempt.status !== 'simulated_pending') throw paymentError('STALE_ATTEMPT', 'The payment attempt is no longer eligible');
        const before = clone({ order, attempt, products: memoryStore.products });
        try {
          await releaseReservation(order);
          Object.assign(attempt, { status: 'simulated_failed', completedAt: new Date().toISOString(), failureReason, updatedAt: new Date().toISOString() });
          Object.assign(order, { status: 'payment_failed', stateVersion: Number(order.stateVersion || 0) + 1, inventoryReleasedAt: new Date().toISOString(), 'inventoryReservation': { ...(order.inventoryReservation || {}), state: 'released', releasedAt: new Date().toISOString() }, payment: { ...(order.payment || {}), status: 'simulated_failed', reference: attempt.paymentReference, currentAttemptId: attempt.attemptId, attemptedAt: new Date().toISOString(), lastOutcome: 'failure' }, updatedAt: new Date().toISOString() });
          return { order: clone(order), attempt: plain(attempt) };
        } catch (error) {
          Object.assign(order, before.order);
          Object.assign(attempt, before.attempt);
          memoryStore.products = before.products;
          throw error;
        }
      }
      const session = await mongoose.startSession();
      try {
        let result;
        await session.withTransaction(async () => {
          const order = await Order.findOne({ orderNumber, customerId }).session(session).lean();
          ownership(order, customerId);
          checkExpectedOrder(order, expectedStateVersion, FAILURE_ORDER_STATES);
          const attempt = await PaymentAttempt.findOne({ attemptId, orderNumber, customerId }).session(session).lean();
          checkAttemptOwner(attempt, orderNumber, customerId);
          if (!attempt.isCurrent) throw paymentError('NON_CURRENT_ATTEMPT', 'The payment attempt is not current');
          if (attempt.status !== 'simulated_pending') throw paymentError('STALE_ATTEMPT', 'The payment attempt is no longer eligible');
          await releaseReservation(order, { session });
          const updatedAttempt = await PaymentAttempt.findOneAndUpdate(
            { _id: attempt._id, isCurrent: true, status: 'simulated_pending' },
            { $set: { status: 'simulated_failed', completedAt: new Date(), failureReason } },
            { new: true, session, runValidators: true }
          ).lean();
          const updatedOrder = await Order.findOneAndUpdate(
            { _id: order._id, customerId, stateVersion: order.stateVersion, status: { $in: [...FAILURE_ORDER_STATES] } },
            { $set: { status: 'payment_failed', inventoryReleasedAt: new Date(), 'inventoryReservation.state': 'released', 'inventoryReservation.releasedAt': new Date(), 'payment.status': 'simulated_failed', 'payment.reference': attempt.paymentReference, 'payment.currentAttemptId': attempt.attemptId, 'payment.attemptedAt': new Date(), 'payment.lastOutcome': 'failure' }, $inc: { stateVersion: 1 } },
            { new: true, session, runValidators: true }
          ).lean();
          if (!updatedAttempt || !updatedOrder) throw paymentError('STALE_ATTEMPT', 'The order changed during payment failure');
          result = { order: updatedOrder, attempt: plain(updatedAttempt) };
        });
        return result;
      } finally {
        await session.endSession();
      }
    });
  },

  // Explicit aliases keep the repository API readable at call sites.
  getByAttemptId(...args) { return this.findByAttemptId(...args); },
  getByOrderNumberAndCustomer(...args) { return this.findByOrderNumberAndCustomer(...args); },
  getCurrentAttempt(...args) { return this.findCurrentAttempt(...args); },
  createPaymentAttempt(...args) { return this.createAttempt(...args); }
};

export { paymentError };
