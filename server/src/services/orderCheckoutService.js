import { randomBytes } from 'node:crypto';
import { runInTransaction } from '../repositories/transaction.js';
import { orderRepository } from '../repositories/orderRepository.js';
import { inventoryRepository } from '../repositories/inventoryRepository.js';
import { promotionRepository } from '../repositories/promotionRepository.js';
import { checkoutIdempotencyRepository } from '../repositories/checkoutIdempotencyRepository.js';
import { hashCheckoutRequest, priceOrder, resolveOrderItems } from './orderPricing.js';
import { badRequest, conflict, forbidden } from '../utils/ApiError.js';

export const MAX_ORDER_NUMBER_ATTEMPTS = 5;
export const CASH_ON_DELIVERY_METHOD = 'cash_on_delivery_simulated';

export function generateOrderNumber() {
  const now = new Date();
  const datePart = [
    now.getUTCFullYear(),
    String(now.getUTCMonth() + 1).padStart(2, '0'),
    String(now.getUTCDate()).padStart(2, '0')
  ].join('');
  return `FST-${datePart}-${randomBytes(3).toString('hex').toUpperCase()}`;
}

function duplicateOrderNumberError(orderNumber) {
  const error = new Error(
    'E11000 duplicate key error collection: orders index: orderNumber_1'
  );
  error.code = 11000;
  error.keyPattern = { orderNumber: 1 };
  error.keyValue = { orderNumber };
  return error;
}

function duplicateKeyKind(error) {
  const cause = error?.cause;
  const code = Number(error?.code ?? cause?.code);
  if (code !== 11000) return null;
  const keyPattern = error?.keyPattern || cause?.keyPattern || {};
  const keyValue = error?.keyValue || cause?.keyValue || {};
  const message = String(error?.message || cause?.message || '');

  if (keyPattern.customerId
    || keyPattern.idempotencyKey
    || /checkout_idempotency|unique_checkout_idempotency/i.test(message)) {
    return 'idempotency';
  }
  if (keyPattern.orderNumber
    || Object.hasOwn(keyValue, 'orderNumber')
    || /orderNumber_1|collection: orders/i.test(message)) {
    return 'orderNumber';
  }
  return 'other';
}

function resolveCustomerFields(user, input) {
  const useProfile = user?.role === 'customer' && !user.isSample;
  return {
    customerName: useProfile ? user.name : input.customerName,
    customerPhone: useProfile && user.phone ? user.phone : input.customerPhone
  };
}

function orderItemsForStorage(items) {
  return items.map(({ category: _category, ...item }) => item);
}

function baseOrderData({
  orderNumber,
  customerId,
  customerName,
  customerPhone,
  input,
  priced,
  now,
  status,
  payment
}) {
  return {
    orderNumber,
    customerId,
    customerName,
    customerPhone,
    fulfilmentMethod: input.fulfilmentMethod,
    deliveryArea: input.fulfilmentMethod === 'delivery' ? input.deliveryArea : '',
    deliveryAddress: input.fulfilmentMethod === 'delivery' ? input.deliveryAddress : '',
    items: orderItemsForStorage(priced.items),
    subtotalGhs: priced.subtotalGhs,
    deliveryFeeGhs: priced.deliveryFeeGhs,
    discountGhs: priced.discountGhs,
    promotion: priced.appliedPromotion || undefined,
    totalGhs: priced.totalGhs,
    status,
    stateVersion: 0,
    payment,
    notes: input.notes,
    isPrototype: true,
    inventoryReservedAt: now,
    inventoryReservation: {
      state: 'reserved',
      reservedAt: now
    },
    cancellation: { status: '' }
  };
}

function nextOrderNumber(override) {
  if (typeof override === 'function') return override();
  if (typeof orderCheckoutService.generateOrderNumber === 'function') {
    return orderCheckoutService.generateOrderNumber();
  }
  return generateOrderNumber();
}

async function replayCheckout(existing, requestHash, requestHashVersion) {
  if (existing.requestPayloadHash !== requestHash
    || Number(existing.requestHashVersion ?? 1) !== Number(requestHashVersion)) {
    throw conflict('The idempotency key was used with a different request payload');
  }
  const order = await orderRepository.findByOrderNumber(existing.orderNumber);
  if (!order) {
    const error = new Error('The idempotent checkout order could not be found');
    error.code = 'CHECKOUT_REPLAY_ORDER_MISSING';
    throw error;
  }
  return { replayed: true, order };
}

async function createLegacyOrder({ input, user = null, generateOrderNumber: generator } = {}) {
  const customer = resolveCustomerFields(user, input);
  const customerId = user?.id || 'guest-prototype';
  const isCashOnDelivery = input.paymentMethod === CASH_ON_DELIVERY_METHOD;

  for (let attempt = 1; attempt <= MAX_ORDER_NUMBER_ATTEMPTS; attempt += 1) {
    try {
      return await runInTransaction(async () => {
        const resolvedItems = await resolveOrderItems(input.items);
        const priced = await priceOrder({
          items: input.items,
          resolvedItems,
          fulfilmentMethod: input.fulfilmentMethod,
          promoCode: input.promoCode
        });
        const orderNumber = nextOrderNumber(generator);
        if (await orderRepository.findByOrderNumber(orderNumber)) {
          throw duplicateOrderNumberError(orderNumber);
        }
        const now = new Date();
        await inventoryRepository.reserve(priced.items);
        const order = await orderRepository.create(baseOrderData({
          orderNumber,
          customerId,
          ...customer,
          input,
          priced,
          now,
          status: 'placed',
          payment: {
            method: input.paymentMethod,
            status: isCashOnDelivery ? 'simulated_pending' : 'simulated_paid',
            reference: `SIM-${randomBytes(4).toString('hex').toUpperCase()}`,
            simulated: true
          }
        }));
        if (priced.appliedPromotion) {
          await promotionRepository.incrementUsage(priced.appliedPromotion.promotionId, { now });
        }
        return order;
      });
    } catch (error) {
      if (duplicateKeyKind(error) === 'orderNumber' && attempt < MAX_ORDER_NUMBER_ATTEMPTS) {
        continue;
      }
      throw error;
    }
  }
  throw new Error('Unable to allocate a unique order number');
}

async function createPrepaidOrder({
  request,
  customer,
  idempotencyKey,
  generateOrderNumber: generator
} = {}) {
  if (!customer?.id || customer.role !== 'customer') {
    throw forbidden('Only authenticated customers can use prepaid checkout');
  }
  if (request.paymentMethod === CASH_ON_DELIVERY_METHOD) {
    throw badRequest('Cash on delivery is not available for prepaid checkout');
  }
  const key = String(idempotencyKey ?? '').trim();
  if (!key) throw badRequest('An idempotency key is required');

  const customerId = customer.id;
  const customerFields = resolveCustomerFields(customer, request);

  for (let attempt = 1; attempt <= MAX_ORDER_NUMBER_ATTEMPTS; attempt += 1) {
    try {
      return await runInTransaction(async () => {
        const existing = await checkoutIdempotencyRepository.findByCustomerAndKey(
          customerId,
          key
        );
        if (existing) {
          const resolvedItems = await resolveOrderItems(request.items);
          const { hash: requestPayloadHash, version: requestHashVersion } = await hashCheckoutRequest(
            request,
            { resolvedItems }
          );
          return replayCheckout(existing, requestPayloadHash, requestHashVersion);
        }

        const resolvedItems = await resolveOrderItems(request.items);
        const priced = await priceOrder({
          items: request.items,
          resolvedItems,
          fulfilmentMethod: request.fulfilmentMethod,
          promoCode: request.promoCode
        });
        const { hash: requestPayloadHash, version: requestHashVersion } = await hashCheckoutRequest(
          request,
          { resolvedItems }
        );
        const orderNumber = nextOrderNumber(generator);
        if (await orderRepository.findByOrderNumber(orderNumber)) {
          throw duplicateOrderNumberError(orderNumber);
        }
        const now = new Date();
        await checkoutIdempotencyRepository.create({
          customerId,
          idempotencyKey: key,
          requestPayloadHash,
          requestHashVersion,
          orderNumber
        });
        await inventoryRepository.reserve(priced.items);
        const order = await orderRepository.create(baseOrderData({
          orderNumber,
          customerId,
          ...customerFields,
          input: request,
          priced,
          now,
          status: 'payment_pending',
          payment: {
            method: request.paymentMethod,
            status: 'simulated_pending',
            reference: '',
            simulated: true,
            currentAttemptId: '',
            lastOutcome: ''
          }
        }));
        if (priced.appliedPromotion) {
          await promotionRepository.incrementUsage(priced.appliedPromotion.promotionId, { now });
        }
        return { replayed: false, order };
      });
    } catch (error) {
      const kind = duplicateKeyKind(error);
      if (kind === 'idempotency') {
        const existing = await checkoutIdempotencyRepository.findByCustomerAndKey(
          customerId,
          key
        );
        if (existing) {
          const resolvedItems = await resolveOrderItems(request.items);
          const { hash: requestPayloadHash, version: requestHashVersion } = await hashCheckoutRequest(
            request,
            { resolvedItems }
          );
          return replayCheckout(existing, requestPayloadHash, requestHashVersion);
        }
        throw error;
      }
      if (kind === 'orderNumber' && attempt < MAX_ORDER_NUMBER_ATTEMPTS) {
        continue;
      }
      throw error;
    }
  }
  throw new Error('Unable to allocate a unique order number');
}

export {
  CHECKOUT_REQUEST_HASH_VERSION,
  canonicalizeCheckoutRequest,
  hashCheckoutRequest,
  normalizeOrderItems,
  resolveOrderItems,
  priceOrder,
  resolvePromotionForOrder
} from './orderPricing.js';

export const orderCheckoutService = {
  createLegacyOrder,
  createPrepaidOrder,
  generateOrderNumber
};

export default orderCheckoutService;
