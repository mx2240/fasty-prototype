/**
 * Shared state vocabulary for the order, payment, and inventory-reservation
 * domains. Legacy persisted/API values remain supported while newer workflow
 * paths use this vocabulary for validation and concurrency decisions.
 */

export const ORDER_LIFECYCLE_STATES = Object.freeze([
  'created',
  'payment_pending',
  'payment_failed',
  'confirmed',
  'processing',
  'ready_dispatch',
  'ready_pickup',
  'assigned',
  'collected',
  'out_for_delivery',
  'delivery_failed',
  'cancellation_requested',
  'delivered',
  'cancelled'
]);

export const PAYMENT_STATES = Object.freeze([
  'simulated_pending',
  'simulated_paid',
  'simulated_failed',
  'verification_pending',
  'verified_success',
  'verified_failure',
  'refund_pending',
  'refunded',
  'cod_due',
  'cod_collected'
]);

export const INVENTORY_RESERVATION_STATES = Object.freeze([
  'reservation_pending',
  'reserved',
  'reservation_expired',
  'released',
  'commit_pending',
  'committed',
  'failed_reservation',
  'failed_commitment'
]);

/**
 * Existing persisted/API values remain supported as compatibility inputs.
 * They are aliases only; they do not expand the authoritative lifecycle
 * vocabulary above.
 */
export const LEGACY_ORDER_STATUS_ALIASES = Object.freeze({
  placed: 'created',
  packing: 'processing'
});

export const STATE_TYPES = Object.freeze({
  order: 'order',
  payment: 'payment',
  inventoryReservation: 'inventoryReservation'
});

export const ORDER_LIFECYCLE_TRANSITIONS = Object.freeze({
  created: Object.freeze(['payment_pending', 'confirmed', 'cancellation_requested', 'cancelled']),
  payment_pending: Object.freeze(['payment_failed', 'confirmed', 'cancellation_requested', 'cancelled']),
  payment_failed: Object.freeze(['payment_pending', 'cancellation_requested', 'cancelled']),
  confirmed: Object.freeze(['processing', 'cancellation_requested', 'cancelled']),
  processing: Object.freeze(['ready_dispatch', 'ready_pickup', 'cancellation_requested', 'cancelled']),
  ready_dispatch: Object.freeze(['assigned', 'cancellation_requested', 'cancelled']),
  ready_pickup: Object.freeze(['collected', 'cancellation_requested', 'cancelled']),
  assigned: Object.freeze(['collected', 'cancellation_requested', 'cancelled']),
  collected: Object.freeze(['out_for_delivery', 'delivery_failed', 'delivered']),
  out_for_delivery: Object.freeze(['delivered', 'delivery_failed']),
  delivery_failed: Object.freeze(['out_for_delivery', 'cancellation_requested', 'cancelled']),
  cancellation_requested: Object.freeze(['cancelled']),
  delivered: Object.freeze([]),
  cancelled: Object.freeze([])
});

export const PAYMENT_STATE_TRANSITIONS = Object.freeze({
  simulated_pending: Object.freeze(['simulated_paid', 'simulated_failed']),
  // Simulated outcomes are authoritative for simulated attempts. They must not
  // be represented as externally verified outcomes.
  simulated_paid: Object.freeze([]),
  simulated_failed: Object.freeze([]),
  verification_pending: Object.freeze(['verified_success', 'verified_failure']),
  verified_success: Object.freeze(['refund_pending']),
  verified_failure: Object.freeze(['verification_pending']),
  refund_pending: Object.freeze(['refunded']),
  refunded: Object.freeze([]),
  cod_due: Object.freeze(['cod_collected']),
  cod_collected: Object.freeze([])
});

export const INVENTORY_RESERVATION_TRANSITIONS = Object.freeze({
  reservation_pending: Object.freeze(['reserved', 'failed_reservation']),
  reserved: Object.freeze(['reservation_expired', 'released', 'commit_pending']),
  reservation_expired: Object.freeze(['released']),
  released: Object.freeze([]),
  commit_pending: Object.freeze(['committed', 'failed_commitment']),
  committed: Object.freeze([]),
  failed_reservation: Object.freeze(['reservation_pending']),
  failed_commitment: Object.freeze(['commit_pending', 'released'])
});
