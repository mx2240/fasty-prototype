import { orderRepository } from '../repositories/orderRepository.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { badRequest, notFound } from '../utils/ApiError.js';
import { isValidOrderStatusTransition } from '../config/admin.js';
import { assertFulfilmentEligible, isTerminalFulfilmentOrder } from '../utils/fulfilmentEligibility.js';

const recencyTime = (order) => {
  const value = order?.createdAt ? new Date(order.createdAt).getTime() : 0;
  return Number.isFinite(value) ? value : 0;
};

export const listAdminOrders = asyncHandler(async (req, res) => {
  const { status, search, customer } = req.validated?.query ?? {};
  let orders = await orderRepository.list();

  if (status && status !== 'all') {
    orders = orders.filter((o) => o.status === status);
  }
  if (search) {
    const term = search.toLowerCase();
    orders = orders.filter(
      (o) =>
        o.orderNumber.toLowerCase().includes(term) ||
        String(o.customerName ?? '').toLowerCase().includes(term)
    );
  }
  if (customer) {
    const term = customer.toLowerCase();
    orders = orders.filter((o) => String(o.customerName ?? '').toLowerCase().includes(term));
  }

  orders = [...orders].sort((a, b) => recencyTime(b) - recencyTime(a));
  sendSuccess(res, { data: orders, meta: { count: orders.length } });
});

export const getAdminOrder = asyncHandler(async (req, res) => {
  const order = await orderRepository.findByOrderNumber(req.validated.params.orderNumber);
  if (!order) throw notFound('Order not found');
  sendSuccess(res, { data: order });
});

export const updateAdminOrderStatus = asyncHandler(async (req, res) => {
  const { orderNumber } = req.validated.params;
  const { status } = req.validated.body;
  const order = await orderRepository.findByOrderNumber(orderNumber);
  if (!order) throw notFound('Order not found');
  if (status === 'cancelled') {
    throw badRequest('Use the cancellation request workflow to cancel an order');
  }
  if (status === 'confirmed' || status === 'packing'
    || status === 'out_for_delivery' || status === 'delivered') {
    assertFulfilmentEligible(order, 'Unpaid, cancelled or ineligible orders cannot be moved through fulfilment');
  }
  if (isTerminalFulfilmentOrder(order) && status !== order.status) {
    throw badRequest('Terminal fulfilment orders cannot be moved back into active fulfilment');
  }
  if (status === 'delivered' || status === 'out_for_delivery') {
    throw badRequest('Use the existing warehouse and rider fulfilment workflows to commit or progress delivery');
  }
  if (!isValidOrderStatusTransition(order.status, status)) {
    throw badRequest(`Invalid status transition from '${order.status}' to '${status}'`);
  }
  const updated = await orderRepository.update(orderNumber, { status });
  sendSuccess(res, { data: updated, message: 'Order status updated' });
});
