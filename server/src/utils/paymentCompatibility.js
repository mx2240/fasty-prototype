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
