import { orderRepository } from '../repositories/orderRepository.js';
import { warehouseRepository } from '../repositories/warehouseRepository.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { badRequest, conflict, notFound } from '../utils/ApiError.js';

const finalize = async (order, actor, decisionNote = '') => {
  const now = new Date();
  const updated = await orderRepository.finalizeCancellationWithInventory({
    orderNumber: order.orderNumber,
    items: order.inventoryReservedAt ? order.items : [],
    filter: {
      status: 'cancellation_requested',
      'cancellation.status': 'pending',
      stateVersion: order.cancellation.requestVersion,
      inventoryCommittedAt: null
    },
    patch: {
      status: 'cancelled',
      inventoryReleasedAt: order.inventoryReservedAt ? now : order.inventoryReleasedAt,
      'cancellation.status': 'approved',
      'cancellation.decidedBy': actor.id,
      'cancellation.decidedAt': now,
      'cancellation.decisionNote': decisionNote
    }
  });
  if (!updated) throw conflict('The order changed and is no longer eligible for cancellation approval');
  await warehouseRepository.activity({
    orderNumber: order.orderNumber,
    type: 'cancellation_approved',
    message: `${actor.name} approved cancellation${decisionNote ? `: ${decisionNote}` : ''}`,
    user: actor
  });
  return updated;
};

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
  const updated = await orderRepository.rejectCancellationSnapshot({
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
  });
  if (!updated) throw conflict('The order changed and the cancellation request is stale');
  await warehouseRepository.activity({
    orderNumber,
    type: 'cancellation_rejected',
    message: `${req.demoUser.name} rejected the cancellation request${note ? `: ${note}` : ''}`,
    user: req.demoUser
  });
  return sendSuccess(res, { data: updated, message: 'Cancellation request rejected' });
});
