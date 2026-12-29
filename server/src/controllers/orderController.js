import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { CHECKOUT_CONFIG, PAYMENT_METHOD_IDS } from '../config/checkout.js';
import { catalogRepository } from '../repositories/catalogRepository.js';
import { orderRepository } from '../repositories/orderRepository.js';
import { sessionRepository } from '../repositories/sessionRepository.js';
import { userRepository } from '../repositories/userRepository.js';
import { inventoryRepository } from '../repositories/inventoryRepository.js';
import { warehouseRepository } from '../repositories/warehouseRepository.js';
import { promotionRepository } from '../repositories/promotionRepository.js';
import { paymentRepository } from '../repositories/paymentRepository.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { badRequest, conflict, forbidden, notFound, unauthorized, ApiError } from '../utils/ApiError.js';
import { hasActivePaymentReservation } from '../utils/paymentCompatibility.js';

const PAYMENT_CONFLICT_CODES = new Set([
  'STALE_ATTEMPT',
  'NON_CURRENT_ATTEMPT',
  'CANCELLATION_PENDING',
  'INVALID_ORDER_STATE',
  'IDEMPOTENCY_PAYLOAD_MISMATCH',
  'DUPLICATE_CURRENT_ATTEMPT',
  'DUPLICATE_ATTEMPT_ID',
  'DUPLICATE_PAYMENT_REFERENCE',
  'RESERVATION_UNAVAILABLE',
  'INSUFFICIENT_RESERVED_STOCK'
]);

function mapPaymentError(error) {
  if (error instanceof ApiError) return error;
  // PaymentRepositoryError messages are fixed, non-sensitive literals.
  if (error?.name === 'PaymentRepositoryError' && PAYMENT_CONFLICT_CODES.has(error.code)) {
    return conflict(error.message);
  }
  if (error?.code === 11000) {
    return conflict('A record with these details already exists');
  }
  // Unexpected persistence or programming failures surface as a generic 500 so
  // stack traces, driver errors, and connection details never reach clients.
  const internal = new ApiError(500, 'Internal server error');
  internal.cause = error;
  return internal;
}

const roundMoney = (value) => Math.round((value + Number.EPSILON) * 100) / 100;

const orderItemSchema = z.object({
  productId: z.string().trim().min(1).max(120),
  quantity: z
    .number()
    .int('Quantity must be a whole number')
    .min(1, 'Quantity must be at least 1')
    .max(CHECKOUT_CONFIG.maxQuantityPerItem, `Maximum ${CHECKOUT_CONFIG.maxQuantityPerItem} per item`)
});

const promoCodeSchema = z.preprocess(
  (value) => {
    if (typeof value !== 'string') return value;
    const trimmed = value.trim().toUpperCase();
    return trimmed === '' ? undefined : trimmed;
  },
  z.string().min(1).max(40).regex(/^[A-Z0-9_-]+$/, 'Enter a valid promo code').optional()
);

export const createOrderSchema = z.object({
  body: z
    .object({
      customerName: z.string().trim().min(2, 'Enter a sample customer name').max(100),
      customerPhone: z
        .string()
        .trim()
        .min(7, 'Enter a sample phone number')
        .max(30)
        .regex(/^[0-9+\s()-]+$/, 'Phone number may only contain digits, spaces, +, - and parentheses'),
      fulfilmentMethod: z.enum(['delivery', 'pickup'], {
        errorMap: () => ({ message: 'Choose delivery or pickup' })
      }),
      deliveryArea: z.string().trim().max(80).optional().default(''),
      deliveryAddress: z.string().trim().max(240).optional().default(''),
      notes: z.string().trim().max(400).optional().default(''),
      paymentMethod: z.enum(PAYMENT_METHOD_IDS, {
        errorMap: () => ({ message: 'Choose a simulated payment option' })
      }),
      promoCode: promoCodeSchema,
      items: z
        .array(orderItemSchema)
        .min(1, 'Add at least one product to your basket')
        .max(CHECKOUT_CONFIG.maxItemsPerOrder),
      demoToken: z.string().optional()
    })
    .superRefine((data, ctx) => {
      if (data.fulfilmentMethod === 'delivery') {
        if (!data.deliveryArea) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['deliveryArea'],
            message: 'Select a sample delivery area'
          });
        }
        if (data.deliveryAddress.length < 5) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['deliveryAddress'],
            message: 'Enter a sample delivery address'
          });
        }
      }
    })
});

export const orderParamsSchema = z.object({
  params: z.object({
    orderNumber: z
      .string()
      .trim()
      .regex(/^FST-\d{8}-[A-F0-9]{6}$/, 'Invalid order reference format')
  })
});

export const validatePromoSchema = z.object({
  body: z.object({
    code: promoCodeSchema,
    items: z.array(orderItemSchema).min(1).max(CHECKOUT_CONFIG.maxItemsPerOrder),
    fulfilmentMethod: z.enum(['delivery', 'pickup'])
  })
});

function generateOrderNumber() {
  const now = new Date();
  const datePart = [
    now.getUTCFullYear(),
    String(now.getUTCMonth() + 1).padStart(2, '0'),
    String(now.getUTCDate()).padStart(2, '0')
  ].join('');
  return `FST-${datePart}-${randomBytes(3).toString('hex').toUpperCase()}`;
}

const normalizePromoCode = (code) => {
  if (typeof code !== 'string') return '';
  return code.trim().toUpperCase();
};

const getPromotionUsageCount = async (promotion) => {
  const orders = await orderRepository.list();
  const code = normalizePromoCode(promotion.code);
  const promoId = String(promotion.id || promotion._id || '');
  return orders.filter((order) => {
    if (!order || order.status === 'cancelled') return false;
    const sameCode = code && normalizePromoCode(order.promotion?.code) === code;
    const sameId = promoId && String(order.promotion?.promotionId || '') === promoId;
    return Boolean(sameCode || sameId);
  }).length;
};

async function resolvePromotionForOrder({ promoCode, items, subtotalGhs }) {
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
    const usageCount = await getPromotionUsageCount(promotion);
    if (usageCount >= promotion.usageLimit) throw badRequest('This promo code has reached its usage limit.');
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

/** Returns prototype checkout values (demo delivery fee, sample Kumasi areas, simulated payment options). */
export const getCheckoutConfig = asyncHandler(async (_req, res) => {
  sendSuccess(res, {
    data: CHECKOUT_CONFIG,
    meta: { simulated: true, prototype: true }
  });
});

export const validatePromo = asyncHandler(async (req, res) => {
  const input = req.validated.body;
  const code = normalizePromoCode(input.code);
  if (!code) throw badRequest('Enter a promo code.');

  const quantities = new Map();
  for (const item of input.items) {
    const next = (quantities.get(item.productId) || 0) + item.quantity;
    if (next > CHECKOUT_CONFIG.maxQuantityPerItem) {
      throw badRequest(`Maximum ${CHECKOUT_CONFIG.maxQuantityPerItem} units allowed per product`);
    }
    quantities.set(item.productId, next);
  }

  const resolvedItems = [];
  for (const [productId, quantity] of quantities.entries()) {
    const product = await catalogRepository.findById(productId);
    if (!product) throw badRequest(`Product not found: ${productId}`);
    const unitPriceGhs = roundMoney(Number(product.priceGhs));
    resolvedItems.push({
      productId: product.id,
      category: product.category || '',
      quantity,
      unitPriceGhs,
      lineTotalGhs: roundMoney(unitPriceGhs * quantity)
    });
  }
  const subtotalGhs = roundMoney(resolvedItems.reduce((sum, item) => sum + item.lineTotalGhs, 0));
  const appliedPromotion = await resolvePromotionForOrder({ promoCode: code, items: resolvedItems, subtotalGhs });
  sendSuccess(res, {
    message: 'Promo code applied.',
    data: {
      code: appliedPromotion.code,
      promotionId: appliedPromotion.promotionId,
      title: appliedPromotion.title,
      discountType: appliedPromotion.discountType,
      value: appliedPromotion.value,
      discountAmountGhs: appliedPromotion.discountAmountGhs,
      subtotalGhs
    },
    meta: { simulated: true, prototype: true }
  });
});

/**
 * Creates a simulated demo order. All prices, totals, fees and customer identity
 * are resolved on the server — client-supplied prices or totals are ignored.
 */
export const createOrder = asyncHandler(async (req, res) => {
  const input = req.validated.body;

  // Merge duplicate product lines so a single product cannot bypass the per-item cap.
  const quantities = new Map();
  for (const item of input.items) {
    const next = (quantities.get(item.productId) || 0) + item.quantity;
    if (next > CHECKOUT_CONFIG.maxQuantityPerItem) {
      throw badRequest(
        `Maximum ${CHECKOUT_CONFIG.maxQuantityPerItem} units allowed per product`,
        [{ path: 'body.items', message: `Too many units requested for ${item.productId}` }]
      );
    }
    quantities.set(item.productId, next);
  }

  const resolvedItems = [];
  for (const [productId, quantity] of quantities.entries()) {
    const product = await catalogRepository.findById(productId);
    if (!product) throw badRequest(`Product not found: ${productId}`);
    if (product.stock < 1) throw badRequest(`${product.name} is currently out of stock`);
    if (quantity > Number(product.stock || 0) - Number(product.reserved || 0)) {
      throw badRequest(`Only ${Math.max(0, Number(product.stock || 0) - Number(product.reserved || 0))} of ${product.name} available in sample stock`);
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
  const deliveryFeeGhs =
    input.fulfilmentMethod === 'delivery' ? CHECKOUT_CONFIG.deliveryFeeGhs : CHECKOUT_CONFIG.pickupFeeGhs;

  const appliedPromotion = await resolvePromotionForOrder({
    promoCode: input.promoCode,
    items: resolvedItems,
    subtotalGhs
  });
  const discountGhs = appliedPromotion?.discountAmountGhs || 0;
  const totalGhs = roundMoney(Math.max(0, subtotalGhs - discountGhs) + deliveryFeeGhs);

  const demoUserId = input.demoToken ? sessionRepository.getUserId(input.demoToken) : null;
  const demoUser = req.user || (demoUserId ? await userRepository.findById(demoUserId) : null);
  const isCashOnDelivery = input.paymentMethod === 'cash_on_delivery_simulated';

  let orderNumber = generateOrderNumber();
  // Guard against the extremely unlikely collision in the same millisecond.
  while (await orderRepository.findByOrderNumber(orderNumber)) {
    orderNumber = generateOrderNumber();
  }

  const reservations = await inventoryRepository.reserve(resolvedItems);
  let order;
  try {
    order = await orderRepository.create({
    orderNumber,
    customerId: demoUser?.id || 'guest-prototype',
     customerName: demoUser?.role === 'customer' && !demoUser.isSample ? demoUser.name : input.customerName,
     customerPhone: demoUser?.role === 'customer' && !demoUser.isSample && demoUser.phone ? demoUser.phone : input.customerPhone,
    fulfilmentMethod: input.fulfilmentMethod,
    deliveryArea: input.fulfilmentMethod === 'delivery' ? input.deliveryArea : '',
    deliveryAddress: input.fulfilmentMethod === 'delivery' ? input.deliveryAddress : '',
    items: resolvedItems.map(({ category: _category, ...item }) => item),
    subtotalGhs,
    deliveryFeeGhs,
    discountGhs,
    promotion: appliedPromotion || undefined,
    totalGhs,
    status: 'placed',
    payment: {
      method: input.paymentMethod,
      status: isCashOnDelivery ? 'simulated_pending' : 'simulated_paid',
      reference: `SIM-${randomBytes(4).toString('hex').toUpperCase()}`,
      simulated: true
    },
    notes: input.notes,
      isPrototype: true,
      inventoryReservedAt: new Date(),
      cancellation: { status: '' }
    });
  } catch (error) {
    await inventoryRepository.release(reservations);
    throw error;
  }

  sendSuccess(res, {
    message: 'Simulated demo order placed. No real payment was processed.',
    data: order,
    meta: { simulated: true, prototype: true },
    statusCode: 201
  });
});

export const listMyOrders = asyncHandler(async (req, res) => {
  const orders = (await orderRepository.list()).filter((order) => order.customerId === req.user.id);
  sendSuccess(res, { data: orders, meta: { simulated: true, prototype: true } });
});

export const paymentAttemptSchema = z.object({
  params: orderParamsSchema.shape.params,
  body: z.object({
    outcome: z.enum(['pending', 'success', 'failure']).default('success'),
    paymentMethod: z.enum(PAYMENT_METHOD_IDS, {
      errorMap: () => ({ message: 'Choose a supported simulated payment option' })
    }).optional(),
    expectedStateVersion: z.number().int().min(0).optional(),
    idempotencyKey: z.string().trim().min(8).max(120).optional()
  })
});

export const getPaymentStatus = asyncHandler(async (req, res) => {
  const order = await orderRepository.findByOrderNumber(req.validated.params.orderNumber);
  if (!order) throw notFound('Order reference not found');
  if (order.customerId !== req.user?.id && !['admin', 'warehouse'].includes(req.user?.role)) {
    throw forbidden('You can only view your own payment');
  }
  sendSuccess(res, { data: order.payment, meta: { simulated: true, prototype: true } });
});

const PAYMENT_TRANSITION_ORDER_STATES = new Set(['created', 'placed', 'payment_pending']);
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._~-]{8,120}$/;

function paymentReplayPayload(order, attempt) {
  if (order?.payment?.currentAttemptId === attempt.attemptId) return order.payment;
  return {
    method: attempt.paymentMethod,
    status: attempt.status,
    reference: attempt.paymentReference,
    simulated: true,
    currentAttemptId: attempt.attemptId,
    lastOutcome: attempt.status === 'simulated_paid' ? 'success' : 'failure'
  };
}

export const attemptPayment = asyncHandler(async (req, res) => {
  try {
    const input = req.validated.body;
    const orderNumber = req.validated.params.orderNumber;
    const customerId = req.user.id;
    const order = await orderRepository.findByOrderNumber(orderNumber);
    if (!order) throw notFound('Order reference not found');
    if (order.customerId !== customerId) throw forbidden('You can only pay for your own order');

    const headerKey = req.header('idempotency-key');
    if (input.idempotencyKey && headerKey && input.idempotencyKey !== headerKey.trim()) {
      throw badRequest('The idempotency key must match in the request body and header');
    }
    const idempotencyKey = (input.idempotencyKey || headerKey || '').trim();
    if (!idempotencyKey) throw badRequest('An idempotency key is required');
    if (!IDEMPOTENCY_KEY_PATTERN.test(idempotencyKey)) {
      throw badRequest('The idempotency key has an invalid format');
    }

    const paymentMethod = input.paymentMethod || order.payment?.method;
    if (!PAYMENT_METHOD_IDS.includes(paymentMethod)) {
      throw badRequest('Choose a supported simulated payment option');
    }
    if (input.paymentMethod && input.paymentMethod !== order.payment?.method) {
      throw badRequest('The payment method does not match the order');
    }

    // Hash only the normalized public request contract. The hash is persisted
    // by the repository for idempotency comparison and is never returned.
    const requestPayloadHash = createHash('sha256')
      .update(JSON.stringify({
        outcome: input.outcome,
        paymentMethod,
        expectedStateVersion: input.expectedStateVersion ?? null
      }))
      .digest('hex');

    const existingByKey = await paymentRepository.findByIdempotencyKey({
      orderNumber,
      customerId,
      idempotencyKey
    });

    // Validate lifecycle, version, and reservation before creating or
    // superseding any durable attempt for a new key. Existing-key replays skip
    // these checks so their original result can be replayed consistently.
    if (!existingByKey) {
      if (order.cancellation?.status === 'pending' || order.status === 'cancellation_requested') {
        throw conflict('Payment cannot transition while cancellation is pending');
      }
      if (!PAYMENT_TRANSITION_ORDER_STATES.has(order.status)) {
        throw conflict('The order is not eligible for this payment transition');
      }
      if (input.expectedStateVersion !== undefined
        && Number(order.stateVersion || 0) !== Number(input.expectedStateVersion)) {
        throw conflict('The order state has changed');
      }
      if (!hasActivePaymentReservation(order)) {
        throw conflict('The order does not have an active inventory reservation');
      }
    }

    const attempt = await paymentRepository.createAttempt({
      orderNumber,
      customerId,
      paymentMethod,
      amountGhs: Number(order.totalGhs || 0),
      currency: 'GHS',
      idempotencyKey,
      requestPayloadHash
    });

    if (!attempt.isCurrent || attempt.supersededByAttemptId || attempt.failureReason === 'superseded') {
      throw conflict('The payment attempt is no longer current');
    }

    // A durable terminal replay returns the existing projection without
    // attempting a second state transition.
    if (attempt.status !== 'simulated_pending') {
      const replayOrder = await orderRepository.findByOrderNumber(orderNumber);
      return sendSuccess(res, {
        data: paymentReplayPayload(replayOrder, attempt),
        message: 'The payment request was already processed.',
        meta: { simulated: true, prototype: true }
      });
    }

    if (input.outcome === 'pending') {
      return sendSuccess(res, {
        data: {
          ...(order.payment || {}),
          method: attempt.paymentMethod,
          status: 'simulated_pending',
          reference: attempt.paymentReference,
          simulated: true,
          currentAttemptId: attempt.attemptId,
          attemptedAt: new Date(attempt.createdAt || Date.now()).toISOString(),
          lastOutcome: 'pending'
        },
        message: 'Simulated payment pending.',
        meta: { simulated: true, prototype: true }
      });
    }

    try {
      const result = input.outcome === 'success'
        ? await paymentRepository.confirmPayment({
          orderNumber,
          customerId,
          attemptId: attempt.attemptId,
          expectedStateVersion: input.expectedStateVersion
        })
        : await paymentRepository.failPayment({
          orderNumber,
          customerId,
          attemptId: attempt.attemptId,
          expectedStateVersion: input.expectedStateVersion
        });

      return sendSuccess(res, {
        data: result.order.payment,
        message: `Simulated payment ${input.outcome}.`,
        meta: { simulated: true, prototype: true }
      });
    } catch (transitionError) {
      const mapped = mapPaymentError(transitionError);
      if (mapped.statusCode === 409) {
        // A concurrent request with the same idempotency key may have completed
        // this exact attempt after createAttempt resolved it. Replay that
        // committed outcome rather than returning a spurious conflict.
        const [freshAttempt, freshOrder] = await Promise.all([
          paymentRepository.findByAttemptId(attempt.attemptId, { customerId }),
          orderRepository.findByOrderNumber(orderNumber)
        ]);
        const completedByConcurrentRetry = freshAttempt
          && freshAttempt.idempotencyKey === idempotencyKey
          && freshOrder?.payment?.currentAttemptId === freshAttempt.attemptId
          && (input.outcome === 'success'
            ? freshAttempt.status === 'simulated_paid'
            : freshAttempt.status === 'simulated_failed' && freshAttempt.failureReason !== 'superseded');
        if (completedByConcurrentRetry) {
          return sendSuccess(res, {
            data: freshOrder.payment,
            message: 'The payment request was already processed.',
            meta: { simulated: true, prototype: true }
          });
        }
      }
      throw mapped;
    }
  } catch (error) {
    throw mapPaymentError(error);
  }
});

export const getOrder = asyncHandler(async (req, res) => {
  const order = await orderRepository.findByOrderNumber(req.validated.params.orderNumber, {
    includePickupPin: true
  });
  if (!order) throw notFound('Order reference not found');
  if (order.customerId !== 'guest-prototype') {
    if (!req.demoUser) throw unauthorized('Sign in with the customer demo profile to view this order');
    if (req.demoUser.role === 'customer' && order.customerId !== req.demoUser.id) {
      throw forbidden('You can only view your own orders');
    }
  }
  const isOwnerCustomer = req.demoUser?.role === 'customer'
    && order.customerId === req.demoUser.id;
  // Only the authenticated customer who owns the delivery may see its
  // verification PIN. It is generated on rider assignment and remains hidden
  // after it has been used.
  const canViewDeliveryPin = isOwnerCustomer
    && order.fulfilmentMethod === 'delivery'
    && order.rider?.deliveryPin
    && !order.rider?.deliveryPinUsedAt;
  if (!canViewDeliveryPin && order.rider?.deliveryPin) {
    order.rider = { ...order.rider };
    delete order.rider.deliveryPin;
  }
  // Pickup PINs are only shown to the owning customer once the order is ready
  // for collection and before it has been used.
  const canViewPickupPin = isOwnerCustomer
    && order.fulfilmentMethod === 'pickup'
    && order.status !== 'delivered'
    && order.status !== 'cancelled'
    && order.warehouse?.stage === 'ready_pickup'
    && order.warehouse?.pickupPin
    && !order.warehouse?.pickupPinUsedAt;
  if (order.warehouse && 'pickupPin' in order.warehouse) {
    if (!canViewPickupPin) {
      order.warehouse = { ...order.warehouse };
      delete order.warehouse.pickupPin;
    }
  }
  sendSuccess(res, {
    data: order,
    meta: { simulated: true, prototype: true }
  });
});

export const cancelOrderSchema = z.object({
  params: orderParamsSchema.shape.params,
  body: z.object({
    reason: z.enum([
      'changed_mind',
      'ordered_by_mistake',
      'incorrect_address',
      'wrong_products',
      'delivery_too_long',
      'other'
    ]),
    note: z.string().trim().max(300).optional().default('')
  })
});

const directCancellationStatuses = new Set(['placed', 'confirmed']);
const processingStages = new Set(['picking', 'picked', 'packing', 'packed', 'ready_dispatch', 'ready_pickup']);

async function loadOwnedOrder(orderNumber, user) {
  const order = await orderRepository.findByOrderNumber(orderNumber);
  if (!order) throw notFound('Order reference not found');
  if (order.customerId !== user.id) throw forbidden('You can only cancel your own orders');
  return order;
}

export const requestCancellation = asyncHandler(async (req, res) => {
  const input = req.validated.body;
  const order = await loadOwnedOrder(req.validated.params.orderNumber, req.demoUser);
  if (order.status === 'cancelled' || order.cancellation?.status === 'approved') {
    throw badRequest('This order is already cancelled');
  }
  if (order.status === 'delivered' || order.status === 'out_for_delivery' || order.rider?.riderId) {
    throw badRequest('Cancellation is unavailable once the order is assigned to a rider or out for delivery. Please contact FASTY support.');
  }
  if (order.cancellation?.status === 'pending') throw conflict('A cancellation request is already pending review');

  const now = new Date();
  const warehouseStage = order.warehouse?.stage || 'new';
  const canRequest = processingStages.has(warehouseStage)
    || (directCancellationStatuses.has(order.status) && warehouseStage === 'new' && !order.warehouse?.claimedBy);
  if (!canRequest) {
    throw badRequest('Cancellation is unavailable for this order at its current stage');
  }
  const updated = await orderRepository.requestCancellationSnapshot({
    orderNumber: order.orderNumber,
    requestedBy: req.demoUser.id,
    requestedAt: now,
    reason: input.reason,
    note: input.note
  });
  if (!updated) throw conflict('The order changed before cancellation could be requested');
  await warehouseRepository.activity({ orderNumber: order.orderNumber, type: 'cancellation_requested', message: `${req.demoUser.name} requested cancellation: ${input.reason}${input.note ? ` — ${input.note}` : ''}`, user: req.demoUser });
  return sendSuccess(res, { data: updated, message: 'Cancellation request submitted for admin review' });
});
