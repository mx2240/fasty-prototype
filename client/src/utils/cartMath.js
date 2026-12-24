import { MAX_QUANTITY_PER_ITEM } from '../config/storefront.js';

export function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function parseMoney(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

export function formatGhs(value) {
  return `GHS ${roundMoney(value).toFixed(2)}`;
}

/** Clamps a requested quantity to a valid whole number within stock and prototype caps. */
export function clampQuantity(quantity, stock = MAX_QUANTITY_PER_ITEM) {
  const parsed = Math.floor(Number(quantity));
  if (!Number.isFinite(parsed) || parsed < 1) return 1;
  const limit = Math.min(
    MAX_QUANTITY_PER_ITEM,
    Number.isFinite(Number(stock)) && Number(stock) > 0 ? Math.floor(Number(stock)) : MAX_QUANTITY_PER_ITEM
  );
  return Math.min(parsed, Math.max(1, limit));
}

/** Normalizes stored cart entries: [{ productId, quantity }] */
export function normalizeStoredCart(value) {
  if (!Array.isArray(value)) return [];
  const merged = new Map();
  for (const entry of value) {
    if (!entry || typeof entry.productId !== 'string' || !entry.productId.trim()) continue;
    const productId = entry.productId.trim();
    const quantity = clampQuantity(entry.quantity);
    merged.set(productId, (merged.get(productId) || 0) + quantity);
  }
  return Array.from(merged, ([productId, quantity]) => ({
    productId,
    quantity: clampQuantity(quantity)
  }));
}

/**
 * Resolves stored cart entries against authoritative catalogue products.
 * Missing or out-of-stock products are flagged rather than priced from localStorage.
 */
export function calculateCartTotals(rawItems, catalogue, deliveryFeeGhs = 0) {
  const byId = new Map((catalogue || []).map((product) => [product.id, product]));
  const lines = [];
  const missingProductIds = [];
  let itemCount = 0;
  let subtotalGhs = 0;

  for (const entry of normalizeStoredCart(rawItems)) {
    const product = byId.get(entry.productId);
    if (!product || product.isActive === false || Number(product.stock) < 1) {
      missingProductIds.push(entry.productId);
      continue;
    }
    const quantity = clampQuantity(entry.quantity, product.stock);
    const unitPriceGhs = roundMoney(parseMoney(product.priceGhs));
    const lineTotalGhs = roundMoney(unitPriceGhs * quantity);
    itemCount += quantity;
    subtotalGhs = roundMoney(subtotalGhs + lineTotalGhs);
    lines.push({ product, quantity, unitPriceGhs, lineTotalGhs });
  }

  const fee = lines.length ? roundMoney(parseMoney(deliveryFeeGhs)) : 0;
  return {
    lines,
    missingProductIds,
    itemCount,
    subtotalGhs,
    deliveryFeeGhs: fee,
    totalGhs: roundMoney(subtotalGhs + fee)
  };
}

export function getStoredQuantity(rawItems, productId) {
  const match = normalizeStoredCart(rawItems).find((item) => item.productId === productId);
  return match ? match.quantity : 0;
}
