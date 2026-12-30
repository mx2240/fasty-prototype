export const ORDER_STATUSES = [
  'placed',
  'confirmed',
  'packing',
  'out_for_delivery',
  'delivered',
  'cancelled'
];

export const CANCELABLE_STATUSES = ['placed', 'confirmed', 'packing', 'out_for_delivery'];

/** Next allowed status transitions for the demo workflow.
 *
 * Delivery progression is rider-controlled: `out_for_delivery` is set automatically
 * when the rider confirms verified bag collection, and `delivered` requires the
 * rider's customer PIN confirmation. The admin order-detail UI therefore exposes
 * no manual delivery actions — only confirmation, packing progression and the
 * cancellation workflow (rider assignment lives on the delivery oversight page).
 */
export function nextStatusActions(status) {
  switch (status) {
    case 'placed':
      return [{ label: 'Confirm order', status: 'confirmed' }];
    case 'confirmed':
      return [{ label: 'Start packing', status: 'packing' }];
    default:
      return [];
  }
}

/** Derived availability for a product document. */
export function productAvailability(product) {
  const stock = Number.isFinite(Number(product?.stock)) ? Number(product.stock) : 0;
  const reserved = Number.isFinite(Number(product?.reserved)) ? Number(product.reserved) : 0;
  const threshold = Number.isFinite(Number(product?.lowStockThreshold))
    ? Number(product.lowStockThreshold)
    : 5;
  const available = Math.max(stock - reserved, 0);
  let status;
  if (stock <= 0) status = 'out_of_stock';
  else if (available > 0 && available <= threshold) status = 'low_stock';
  else status = 'in_stock';
  return { available, status, threshold };
}

export function formatDateValue(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toISOString().slice(0, 10);
}
