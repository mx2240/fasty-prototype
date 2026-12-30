import { INVENTORY_RESERVATION_STATES } from '../config/stateDefinitions.js';

/**
 * Legacy orders predate explicit reservation state and PaymentAttempt records.
 * They remain readable, but an absent reservation state is never treated as an
 * active reservation.
 */
export function getReservationState(order) {
  const state = order?.inventoryReservation?.state;
  if (INVENTORY_RESERVATION_STATES.includes(state)) return state;
  if (order?.inventoryCommittedAt) return 'committed';
  if (order?.inventoryReleasedAt) return 'released';
  return 'reservation_unknown';
}

export function hasEstablishedActiveReservation(order) {
  return getReservationState(order) === 'reserved';
}

/**
 * Reservation eligibility for payment transitions. In addition to an explicit
 * `reserved` state, supports current-checkout orders that persisted
 * `inventoryReservedAt` before explicit reservation states were written — but
 * only while no explicit state, release, or commit timestamp contradicts it.
 * Read compatibility helpers above intentionally remain strict.
 */
export function hasActivePaymentReservation(order) {
  if (hasEstablishedActiveReservation(order)) return true;
  if (order?.inventoryReservation?.state) return false;
  return Boolean(
    order?.inventoryReservedAt
    && !order?.inventoryReleasedAt
    && !order?.inventoryCommittedAt
  );
}

/**
 * Legacy payment records have no attempt pointer. They are returned as legacy
 * compatibility data and are not treated as current PaymentAttempt records.
 */
export function getPaymentAttemptCompatibility(order) {
  const attemptId = order?.payment?.currentAttemptId || '';
  return {
    attemptId,
    legacy: !attemptId
  };
}
