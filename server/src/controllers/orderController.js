import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { CHECKOUT_CONFIG, PAYMENT_METHOD_IDS } from '../config/checkout.js';
import { catalogRepository } from '../repositories/catalogRepository.js';
import { orderRepository } from '../repositories/orderRepository.js';
import { sessionRepository } from '../repositories/sessionRepository.js';
import { userRepository } from '../repositories/userRepository.js';
import { inventoryRepository } from '../repositories/inventoryRepository.js';
import { warehouseRepository } from '../repositories/warehouseRepository.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { badRequest, conflict, forbidden, notFound, unauthorized } from '../utils/ApiError.js';

const roundMoney = (value) => Math.round((value + Number.EPSILON) * 100) / 100;

const orderItemSchema = z.object({
  productId: z.string().trim().min(1).max(120),
  quantity: z
    .number()
    .int('Quantity must be a whole number')
    .min(1, 'Quantity must be at least 1')
    .max(CHECKOUT_CONFIG.maxQuantityPerItem, `Maximum ${CHECKOUT_CONFIG.maxQuantityPerItem} per item`)
});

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

function generateOrderNumber() {
  const now = new Date();
  const datePart = [
    now.getUTCFullYear(),
    String(now.getUTCMonth() + 1).padStart(2, '0'),
    String(now.getUTCDate()).padStart(2, '0')
  ].join('');
  return `FST-${datePart}-${randomBytes(3).toString('hex').toUpperCase()}`;
}

/** Returns prototype checkout values (demo delivery fee, sample Kumasi areas, simulated payment options). */
export const getCheckoutConfig = asyncHandler(async (_req, res) => {
  sendSuccess(res, {
    data: CHECKOUT_CONFIG,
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
  const totalGhs = roundMoney(subtotalGhs + deliveryFeeGhs);

  const demoUserId = input.demoToken ? sessionRepository.getUserId(input.demoToken) : null;
  const demoUser = demoUserId ? await userRepository.findById(demoUserId) : null;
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
    customerName: input.customerName,
    customerPhone: input.customerPhone,
    fulfilmentMethod: input.fulfilmentMethod,
    deliveryArea: input.fulfilmentMethod === 'delivery' ? input.deliveryArea : '',
    deliveryAddress: input.fulfilmentMethod === 'delivery' ? input.deliveryAddress : '',
    items: resolvedItems,
    subtotalGhs,
    deliveryFeeGhs,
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

export const getOrder = asyncHandler(async (req, res) => {
  const order = await orderRepository.findByOrderNumber(req.validated.params.orderNumber);
  if (!order) throw notFound('Order reference not found');
  if (order.customerId !== 'guest-prototype') {
    if (!req.demoUser) throw unauthorized('Sign in with the customer demo profile to view this order');
    if (req.demoUser.role === 'customer' && order.customerId !== req.demoUser.id) {
      throw forbidden('You can only view your own orders');
    }
  }
  // Only the authenticated customer who owns the delivery may see its
  // verification PIN. It is generated on rider assignment and remains hidden
  // after it has been used.
  const canViewDeliveryPin = req.demoUser?.role === 'customer'
    && order.customerId === req.demoUser.id
    && order.fulfilmentMethod === 'delivery'
    && order.rider?.deliveryPin
    && !order.rider?.deliveryPinUsedAt;
  if (!canViewDeliveryPin && order.rider?.deliveryPin) {
    order.rider = { ...order.rider };
    delete order.rider.deliveryPin;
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

async function finalizeCancellation(order, actor, input, decisionNote = '') {
  if (!order.inventoryReleasedAt && order.inventoryReservedAt) {
    await inventoryRepository.release(order.items);
  }
  const now = new Date();
  return orderRepository.update(order.orderNumber, {
    status: 'cancelled',
    inventoryReleasedAt: order.inventoryReservedAt ? now : order.inventoryReleasedAt,
    'cancellation.status': 'approved',
    'cancellation.reason': input.reason || order.cancellation?.reason || '',
    'cancellation.note': input.note ?? order.cancellation?.note ?? '',
    'cancellation.decidedBy': actor.id,
    'cancellation.decidedAt': now,
    'cancellation.decisionNote': decisionNote
  });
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
  if (directCancellationStatuses.has(order.status) && warehouseStage === 'new' && !order.warehouse?.claimedBy) {
    const updated = await finalizeCancellation({ ...order, cancellation: { ...order.cancellation, ...input } }, req.demoUser, input, 'Direct customer cancellation');
    await warehouseRepository.activity({ orderNumber: order.orderNumber, type: 'cancellation_approved', message: `${req.demoUser.name} cancelled the order before warehouse processing`, user: req.demoUser });
    return sendSuccess(res, { data: updated, message: 'Cancellation successful' });
  }
  if (!processingStages.has(warehouseStage)) {
    throw badRequest('Cancellation is unavailable for this order at its current stage');
  }
  const updated = await orderRepository.update(order.orderNumber, {
    'cancellation.status': 'pending',
    'cancellation.reason': input.reason,
    'cancellation.note': input.note,
    'cancellation.requestedBy': req.demoUser.id,
    'cancellation.requestedAt': now
  });
  await warehouseRepository.activity({ orderNumber: order.orderNumber, type: 'cancellation_requested', message: `${req.demoUser.name} requested cancellation: ${input.reason}${input.note ? ` — ${input.note}` : ''}`, user: req.demoUser });
  return sendSuccess(res, { data: updated, message: 'Cancellation request submitted for admin review' });
});
