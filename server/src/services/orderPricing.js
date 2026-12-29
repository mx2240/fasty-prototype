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
 * Merges duplicate product lines, rejects quantities beyond the per-product
 * cap, and returns a deterministic order suitable for hashing and pricing.
 */
export function normalizeOrderItems(items = []) {
  const quantities = new Map();
  for (const item of items) {
    const productId = String(item.productId ?? '').trim();
    const quantity = Number(item.quantity);
    const next = (quantities.get(productId) || 0) + quantity;
    if (next > CHECKOUT_CONFIG.maxQuantityPerItem) {
      throw badRequest(
        `Maximum ${CHECKOUT_CONFIG.maxQuantityPerItem} units allowed per product`,
        [{ path: 'body.items', message: `Too many units requested for ${productId}` }]
      );
    }
    quantities.set(productId, next);
  }
  return [...quantities.entries()]
    .map(([productId, quantity]) => ({ productId, quantity }))
    .sort((left, right) => (left.productId < right.productId ? -1 : left.productId > right.productId ? 1 : 0));
}

/**
 * Canonical representation of the public checkout request. Client-supplied
 * prices, totals, demo tokens and idempotency metadata are intentionally
 * excluded. Effective delivery fields are normalized for pickup.
 */
export function canonicalizeCheckoutRequest(input = {}) {
  const fulfilmentMethod = input.fulfilmentMethod;
  const isDelivery = fulfilmentMethod === 'delivery';
  return {
    customerName: String(input.customerName ?? '').trim(),
    customerPhone: String(input.customerPhone ?? '').trim(),
    fulfilmentMethod,
    deliveryArea: isDelivery ? String(input.deliveryArea ?? '').trim() : '',
    deliveryAddress: isDelivery ? String(input.deliveryAddress ?? '').trim() : '',
    notes: String(input.notes ?? '').trim(),
    paymentMethod: input.paymentMethod,
    promoCode: normalizePromoCode(input.promoCode),
    items: normalizeOrderItems(input.items)
  };
}

export function hashCheckoutRequest(input, { version = CHECKOUT_REQUEST_HASH_VERSION } = {}) {
  const canonical = canonicalizeCheckoutRequest(input);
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
  fulfilmentMethod,
  promoCode,
  checkStock = true,
  requirePromo = false
}) {
  const normalizedItems = normalizeOrderItems(items);
  const resolvedItems = [];

  for (const { productId, quantity } of normalizedItems) {
    const product = await catalogRepository.findById(productId);
    if (!product) throw badRequest(`Product not found: ${productId}`);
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
    resolvedItems.push({
      productId: product.id,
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
    resolvedItems.reduce((sum, item) => sum + item.lineTotalGhs, 0)
  );
  const deliveryFeeGhs = fulfilmentMethod === 'delivery'
    ? CHECKOUT_CONFIG.deliveryFeeGhs
    : CHECKOUT_CONFIG.pickupFeeGhs;
  const appliedPromotion = await resolvePromotionForOrder({
    promoCode,
    items: resolvedItems,
    subtotalGhs
  });
  if (requirePromo && !appliedPromotion) {
    throw badRequest('Enter a promo code.');
  }
  const discountGhs = appliedPromotion?.discountAmountGhs || 0;
  const totalGhs = roundMoney(Math.max(0, subtotalGhs - discountGhs) + deliveryFeeGhs);

  return {
    normalizedItems,
    items: resolvedItems,
    subtotalGhs,
    deliveryFeeGhs,
    discountGhs,
    totalGhs,
    appliedPromotion
  };
}
