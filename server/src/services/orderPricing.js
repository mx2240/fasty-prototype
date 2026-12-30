import { createHash } from 'node:crypto';
import { CHECKOUT_CONFIG } from '../config/checkout.js';
import { catalogRepository } from '../repositories/catalogRepository.js';
import { promotionRepository } from '../repositories/promotionRepository.js';
import { badRequest } from '../utils/ApiError.js';

export const CHECKOUT_REQUEST_HASH_VERSION = 1;

export const roundMoney = (value) => Math.round((value + Number.EPSILON) * 100) / 100;

export function normalizePromoCode(code) {
  if (typeof code !== 'string') return '';
  return code.trim().toUpperCase();
}

/**
 * Resolves product identifiers to canonical products before merging duplicate
 * lines. Both ID and slug aliases therefore contribute to one 20-unit limit.
 */
export async function resolveOrderItems(items = []) {
  const aggregated = new Map();
  for (const item of items) {
    const requestedId = String(item.productId ?? '').trim();
    const quantity = Number(item.quantity);
    const product = await catalogRepository.findById(requestedId);
    if (!product) throw badRequest(`Product not found: ${requestedId}`);

    const productId = String(product.id);
    const next = (aggregated.get(productId)?.quantity || 0) + quantity;
    if (next > CHECKOUT_CONFIG.maxQuantityPerItem) {
      throw badRequest(
        `Maximum ${CHECKOUT_CONFIG.maxQuantityPerItem} units allowed per product`,
        [{ path: 'body.items', message: `Too many units requested for ${productId}` }]
      );
    }
    aggregated.set(productId, { productId, quantity: next, product });
  }

  return [...aggregated.values()].sort((left, right) =>
    left.productId < right.productId ? -1 : left.productId > right.productId ? 1 : 0
  );
}

/**
 * Public canonical line representation: one line per canonical product.
 */
export async function normalizeOrderItems(items = []) {
  const resolved = await resolveOrderItems(items);
  return resolved.map(({ productId, quantity }) => ({ productId, quantity }));
}

function canonicalItemLines(resolvedItems) {
  return resolvedItems
    .map(({ productId, quantity }) => ({ productId: String(productId), quantity: Number(quantity) }))
    .sort((left, right) =>
      left.productId < right.productId ? -1 : left.productId > right.productId ? 1 : 0
    );
}

/**
 * Canonical representation of the public checkout request. The item list is
 * resolved to canonical product IDs before it is used for hashing.
 */
export async function canonicalizeCheckoutRequest(input = {}, resolvedItems = null) {
  const fulfilmentMethod = input.fulfilmentMethod;
  const isDelivery = fulfilmentMethod === 'delivery';
  const items = resolvedItems
    ? canonicalItemLines(resolvedItems)
    : await normalizeOrderItems(input.items);

  return {
    customerName: String(input.customerName ?? '').trim(),
    customerPhone: String(input.customerPhone ?? '').trim(),
    fulfilmentMethod,
    deliveryArea: isDelivery ? String(input.deliveryArea ?? '').trim() : '',
    deliveryAddress: isDelivery ? String(input.deliveryAddress ?? '').trim() : '',
    notes: String(input.notes ?? '').trim(),
    paymentMethod: input.paymentMethod,
    promoCode: normalizePromoCode(input.promoCode),
    items
  };
}

export async function hashCheckoutRequest(
  input,
  { version = CHECKOUT_REQUEST_HASH_VERSION, resolvedItems = null } = {}
) {
  const canonical = await canonicalizeCheckoutRequest(input, resolvedItems);
  const hash = createHash('sha256')
    .update(JSON.stringify({ version, request: canonical }))
    .digest('hex');
  return { hash, version, canonical };
}

export async function resolvePromotionForOrder({ promoCode, items, subtotalGhs }) {
  const code = normalizePromoCode(promoCode);
  if (!code) return null;

  const promotion = await promotionRepository.findByCode(code);
  if (!promotion) throw badRequest('This promo code is not valid.');

  const now = Date.now();
  const start = new Date(promotion.startDate).getTime();
  const end = new Date(promotion.endDate).getTime();
  if (!promotion.isActive) throw badRequest('This promo code is not active.');
  if (Number.isFinite(start) && now < start) throw badRequest('This promo code is not active yet.');
  if (Number.isFinite(end) && now > end) throw badRequest('This promo code has expired.');

  const minOrder = Number(promotion.minOrderValueGhs || 0);
  if (subtotalGhs < minOrder) {
    throw badRequest(`This promo code requires a minimum order of GHS ${minOrder.toFixed(2)}.`);
  }

  const categories = Array.isArray(promotion.categories) ? promotion.categories.filter(Boolean) : [];
  const productIds = Array.isArray(promotion.productIds) ? promotion.productIds.filter(Boolean) : [];
  if (categories.length > 0 || productIds.length > 0) {
    const eligible = items.some((item) => {
      const byProduct = productIds.includes(item.productId);
      const byCategory = categories.includes(item.category);
      return byProduct || byCategory;
    });
    if (!eligible) throw badRequest('This promo code does not apply to the items in your basket.');
  }

  if (typeof promotion.usageLimit === 'number' && promotion.usageLimit >= 0) {
    const usageCount = Number(promotion.usageCount || 0);
    if (usageCount >= promotion.usageLimit) {
      throw badRequest('This promo code has reached its usage limit.');
    }
  }

  let discountGhs = 0;
  if (promotion.discountType === 'percentage') {
    discountGhs = roundMoney((subtotalGhs * Number(promotion.value || 0)) / 100);
  } else {
    discountGhs = roundMoney(Number(promotion.value || 0));
  }
  discountGhs = Math.min(discountGhs, subtotalGhs);
  if (discountGhs <= 0) throw badRequest('This promo code does not provide a valid discount.');

  return {
    promotionId: String(promotion.id || promotion._id || ''),
    code,
    title: promotion.title || '',
    discountType: promotion.discountType,
    value: Number(promotion.value || 0),
    discountAmountGhs: discountGhs
  };
}

/**
 * Shared server-authoritative pricing used by both legacy checkout and the
 * authenticated prepaid checkout. Client prices/totals are never read.
 */
export async function priceOrder({
  items,
  resolvedItems = null,
  fulfilmentMethod,
  promoCode,
  checkStock = true,
  requirePromo = false
}) {
  const resolved = resolvedItems ?? await resolveOrderItems(items);
  const normalizedItems = resolved.map(({ productId, quantity }) => ({ productId, quantity }));
  const pricedItems = [];

  for (const { productId, quantity, product } of resolved) {
    const stock = Number(product.stock || 0);
    const available = Math.max(0, stock - Number(product.reserved || 0));
    if (checkStock) {
      if (stock < 1) throw badRequest(`${product.name} is currently out of stock`);
      if (quantity > available) {
        throw badRequest(
          `Only ${available} of ${product.name} available in sample stock`
        );
      }
    }
    const unitPriceGhs = roundMoney(Number(product.priceGhs));
    pricedItems.push({
      productId,
      name: product.name,
      unit: product.unit,
      category: product.category || '',
      sku: product.sku || '',
      image: product.image || '',
      quantity,
      unitPriceGhs,
      lineTotalGhs: roundMoney(unitPriceGhs * quantity)
    });
  }

  const subtotalGhs = roundMoney(
    pricedItems.reduce((sum, item) => sum + item.lineTotalGhs, 0)
  );
  const deliveryFeeGhs = fulfilmentMethod === 'delivery'
    ? CHECKOUT_CONFIG.deliveryFeeGhs
    : CHECKOUT_CONFIG.pickupFeeGhs;
  const appliedPromotion = await resolvePromotionForOrder({
    promoCode,
    items: pricedItems,
    subtotalGhs
  });
  if (requirePromo && !appliedPromotion) {
    throw badRequest('Enter a promo code.');
  }
  const discountGhs = appliedPromotion?.discountAmountGhs || 0;
  const totalGhs = roundMoney(Math.max(0, subtotalGhs - discountGhs) + deliveryFeeGhs);

  return {
    normalizedItems,
    items: pricedItems,
    subtotalGhs,
    deliveryFeeGhs,
    discountGhs,
    totalGhs,
    appliedPromotion
  };
}
