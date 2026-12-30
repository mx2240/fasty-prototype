import { hasEstablishedActiveReservation } from './paymentCompatibility.js';
import { conflict } from './ApiError.js';

/**
 * Canonical server-side fulfilment eligibility for both new Stage 3.4 prepaid
 * orders and legacy compatibility orders.
 *
 * Prepaid and legacy semantics intentionally differ only where explicit
 * Stage 3.4 payment/cancellation fields exist:
 * - payment_pending/payment_failed are never eligible
 * - pending/approved cancellation pauses fulfilment
 * - delivered/collected states are terminal
 * - legacy COD/already-paid orders with no attempt remain eligible
 */
export function isFulfilmentEligible(order) {
  if (!order) return false;

  if (order.status === 'cancelled'
    || order.status === 'cancellation_requested'
    || order.status === 'delivered'
    || order.status === 'collected') return false;

  if (order.cancellation?.status === 'pending'
    || order.cancellation?.status === 'approved') return false;

  if (order.status === 'payment_pending'
    || order.status === 'payment_failed') return false;

  const paymentStatus = order.payment?.status || '';
  if (paymentStatus === 'simulated_pending'
    || paymentStatus === 'simulated_failed'
    || paymentStatus === 'verified_failure') return false;

  if (paymentStatus === 'simulated_paid'
    || paymentStatus === 'verified_success'
    || paymentStatus === 'cod_collected') return true;

  // Legacy records without explicit Stage 3.4 payment/cancellation fields
  // retain their approved COD/already-paid behaviour.
  if (!order.payment?.currentAttemptId
    && ['placed', 'confirmed', 'packing', 'out_for_delivery'].includes(order.status)) return true;

  // Explicit reservation state plus a paid payment projection is also eligible,
  // including compatibility fixtures that omit the lifecycle status enum.
  if (hasEstablishedActiveReservation(order)) {
    return ['simulated_paid', 'verified_success', 'cod_collected'].includes(paymentStatus);
  }

  return false;
}

export function assertFulfilmentEligible(order, message = 'Order is not eligible for fulfilment') {
  if (!isFulfilmentEligible(order)) {
    // ApiError-backed so the shared error handler returns the intended 409;
    // a plain Error with only a statusCode property would surface as a 500.
    // The legacy name/code are preserved for existing consumers.
    const error = conflict(message);
    error.name = 'FulfilmentIneligibleError';
    error.code = 'FULFILMENT_INELIGIBLE';
    throw error;
  }
}

export function isTerminalFulfilmentOrder(order) {
  return Boolean(order?.status === 'delivered'
    || order?.status === 'collected'
    || order?.warehouse?.stage === 'collected'
    || order?.inventoryCommittedAt);
}
