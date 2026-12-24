const toNumber = (value, fallback) => {
  if (value === null || value === undefined || value === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

/**
 * Server-computed availability for a product document (memory or Mongoose).
 * Derived values are never trusted from client input.
 */
export function computeAvailability(product = {}) {
  const stock = toNumber(product.stock, 0);
  const reserved = Math.max(0, toNumber(product.reserved, 0));
  const lowStockThreshold = Math.max(0, toNumber(product.lowStockThreshold, 5));
  const available = Math.max(stock - reserved, 0);

  let status;
  if (stock <= 0) {
    status = 'out_of_stock';
  } else if (available > 0 && available <= lowStockThreshold) {
    status = 'low_stock';
  } else {
    status = 'in_stock';
  }

  return {
    stock,
    reserved,
    available,
    status,
    lowStock: status !== 'in_stock',
    lowStockThreshold
  };
}

/**
 * Normalizes a product (memory record or Mongoose doc) into a plain object
 * with defaults applied and derived availability attached.
 */
export function productView(product) {
  const obj = typeof product?.toObject === 'function' ? product.toObject() : { ...(product ?? {}) };
  const view = { ...obj };
  view.id = String(view.id ?? view._id ?? '');
  view.sku = view.sku ?? '';
  view.barcode = view.barcode ?? '';
  view.image = view.image ?? '';
  view.shelfLocation = view.shelfLocation ?? '';
  const availability = computeAvailability(view);
  view.reserved = availability.reserved;
  view.lowStockThreshold = availability.lowStockThreshold;
  view.available = availability.available;
  view.status = availability.status;
  view.lowStock = availability.lowStock;
  return view;
}
