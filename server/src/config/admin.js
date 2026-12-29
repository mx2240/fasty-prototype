export const ORDER_STATUSES = [
  'placed',
  'confirmed',
  'packing',
  'out_for_delivery',
  'cancellation_requested',
  'delivered',
  'cancelled'
];

/**
 * Allowed next statuses per current status.
 * delivered and cancelled have no outgoing transitions.
 */
export const ORDER_STATUS_TRANSITIONS = {
  placed: ['confirmed', 'cancelled'],
  confirmed: ['packing', 'cancelled'],
  packing: ['out_for_delivery', 'cancelled'],
  cancellation_requested: [],
  out_for_delivery: ['delivered', 'cancelled'],
  delivered: [],
  cancelled: []
};

export function isValidOrderStatusTransition(currentStatus, nextStatus) {
  return (ORDER_STATUS_TRANSITIONS[currentStatus] || []).includes(nextStatus);
}

export function isOrderStatus(value) {
  return ORDER_STATUSES.includes(value);
}
