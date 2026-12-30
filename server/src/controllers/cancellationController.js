import { orderRepository } from '../repositories/orderRepository.js';
import { warehouseRepository } from '../repositories/warehouseRepository.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { badRequest, conflict, notFound } from '../utils/ApiError.js';
import { runInTransaction } from '../repositories/transaction.js';
import { env } from '../config/env.js';
import { memoryStore } from '../repositories/memoryStore.js';
import { PaymentAttempt } from '../models/PaymentAttempt.js';
import { Promotion } from '../models/Promotion.js';
import { getActiveMongoSession, sessionOptions, applySession } from '../repositories/transactionSession.js';

/**
 * A promotion reference is only castable to an ObjectId when it is a 24-hex
 * string. Anything else must fall through to the code lookup so legacy or
 * foreign references fail closed with 400 instead of a mongoose cast error.
 */
const isObjectIdLike = (value) => /^[a-f\d]{24}$/i.test(String(value));

const finalize = async (order, actor, decisionNote = '') => runInTransaction(async () => {
  const now = new Date();
  const paid = ['simulated_paid', 'verified_success', 'cod_collected'].includes(order.payment?.status);
  const items = order.inventoryReservedAt && order.inventoryReservation?.state !== 'released'
    ? order.items
    : [];

  let cancelledAttempt = null;
  if (!paid) {
    if (env.dbMode === 'mongodb') {
      const session = getActiveMongoSession();
      cancelledAttempt = await PaymentAttempt.findOne({
        orderNumber: order.orderNumber,
        status: 'simulated_pending',
        isCurrent: true
      }).session(session).lean();
      await PaymentAttempt.updateOne(
        { orderNumber: order.orderNumber, status: 'simulated_pending', isCurrent: true },
        { $set: { status: 'simulated_failed', completedAt: now, failureReason: 'order_cancelled', isCurrent: false } },
        { session, runValidators: true }
      );
    } else {
      cancelledAttempt = memoryStore.paymentAttempts.find((item) =>
        item.orderNumber === order.orderNumber && item.status === 'simulated_pending' && item.isCurrent
      ) || null;
      if (cancelledAttempt) Object.assign(cancelledAttempt, {
        status: 'simulated_failed',
        completedAt: now.toISOString(),
        failureReason: 'order_cancelled',
        isCurrent: false,
        updatedAt: now.toISOString()
      });
    }
  }

  if (order.promotion?.promotionId) {
    const promotionId = order.promotion.promotionId;
    if (env.dbMode === 'mongodb') {
      const promotionMatches = isObjectIdLike(promotionId)
        ? [{ _id: promotionId }, { code: promotionId }]
        : [{ code: promotionId }];
      // The positive-usage guard keeps $inc from driving usageCount below zero,
      // mirroring the memory implementation's Math.max(0, ...) floor. It is a
      // conditional atomic update, so concurrent approvals cannot over-decrement.
      const decremented = await Promotion.updateOne(
        { $or: promotionMatches, usageCount: { $gt: 0 } },
        { $inc: { usageCount: -1 } },
        sessionOptions(getActiveMongoSession())
      );
      if (decremented.matchedCount !== 1) {
        const promotion = await applySession(
          Promotion.findOne({ $or: promotionMatches }),
          getActiveMongoSession()
        ).lean();
        // Fail closed (and roll back the cancellation) when the promotion is
        // missing; when it exists at zero the approval proceeds as a no-op,
        // exactly like the memory floor. Legacy null/negative counters are
        // normalized to the same non-negative floor.
        if (!promotion) throw badRequest('Unable to decrement promotion usage');
        if (promotion.usageCount == null || promotion.usageCount < 0) {
          await Promotion.updateOne(
            { _id: promotion._id },
            { $set: { usageCount: 0 } },
            sessionOptions(getActiveMongoSession())
          );
        }
      }
    } else {
      const promotion = memoryStore.promotions.find((item) => item.id === promotionId || item.code === promotionId);
      if (!promotion) throw badRequest('Unable to decrement promotion usage');
      promotion.usageCount = Math.max(0, Number(promotion.usageCount || 0) - 1);
    }
  }

  const patch = {
    status: 'cancelled',
    inventoryReleasedAt: items.length ? now : order.inventoryReleasedAt,
    'inventoryReservation.state': items.length ? 'released' : order.inventoryReservation?.state,
    'inventoryReservation.releasedAt': items.length ? now : order.inventoryReservation?.releasedAt,
    'cancellation.status': 'approved',
    'cancellation.decidedBy': actor.id,
    'cancellation.decidedAt': now,
    'cancellation.decisionNote': decisionNote
  };

  if (!paid) {
    if (!cancelledAttempt) {
      patch['payment.status'] = 'simulated_failed';
      patch['payment.lastOutcome'] = 'failure';
      patch['payment.attemptedAt'] = now;
      patch['payment.reference'] = '';
      patch['payment.currentAttemptId'] = '';
    } else {
      patch['payment.status'] = 'simulated_failed';
      patch['payment.reference'] = cancelledAttempt.paymentReference;
      patch['payment.currentAttemptId'] = cancelledAttempt.attemptId;
      patch['payment.lastOutcome'] = 'failure';
      patch['payment.attemptedAt'] = now;
    }
  }

  const updated = await orderRepository.finalizeCancellationWithInventory({
    orderNumber: order.orderNumber,
    items,
    filter: {
      status: 'cancellation_requested',
      'cancellation.status': 'pending',
      stateVersion: order.cancellation.requestVersion,
      inventoryCommittedAt: null
    },
    patch
  });
  if (!updated) throw conflict('The order changed and is no longer eligible for cancellation approval');
  await warehouseRepository.activity({
    orderNumber: order.orderNumber,
    type: 'cancellation_approved',
    message: `${actor.name} approved cancellation${decisionNote ? `: ${decisionNote}` : ''}`,
    user: actor
  });
  return updated;
});

export const listRequests = asyncHandler(async (_req, res) => {
  const orders = await orderRepository.list();
  sendSuccess(res, {
    data: orders.filter((order) => order.cancellation?.status === 'pending'),
    meta: { count: orders.filter((order) => order.cancellation?.status === 'pending').length }
  });
});

export const decide = asyncHandler(async (req, res) => {
  const { orderNumber } = req.validated.params;
  const { decision, note = '' } = req.validated.body;
  const order = await orderRepository.findByOrderNumber(orderNumber);
  if (!order) throw notFound('Order not found');
  if (order.cancellation?.status !== 'pending') {
    throw badRequest('This order has no pending cancellation request');
  }
  if (decision === 'approve') {
    return sendSuccess(res, {
      data: await finalize(order, req.demoUser, note),
      message: 'Cancellation approved and inventory released'
    });
  }
  const updated = await runInTransaction(async () => orderRepository.rejectCancellationSnapshot({
    orderNumber,
    requestVersion: order.cancellation.requestVersion,
    patch: {
      status: order.cancellation.previousLifecycleState,
      'warehouse.stage': order.cancellation.previousWarehouseStage,
      'rider.status': order.cancellation.previousRiderStatus,
      'cancellation.status': 'rejected',
      'cancellation.decidedBy': req.demoUser.id,
      'cancellation.decidedAt': new Date(),
      'cancellation.decisionNote': note
    }
  }));
  if (!updated) throw conflict('The order changed and the cancellation request is stale');
  await warehouseRepository.activity({
    orderNumber,
    type: 'cancellation_rejected',
    message: `${req.demoUser.name} rejected the cancellation request${note ? `: ${note}` : ''}`,
    user: req.demoUser
  });
  return sendSuccess(res, { data: updated, message: 'Cancellation request rejected' });
});
