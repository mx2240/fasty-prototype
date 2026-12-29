import { catalogRepository } from '../repositories/catalogRepository.js';
import { orderRepository } from '../repositories/orderRepository.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ORDER_STATUSES } from '../config/admin.js';

const recencyTime = (order) => {
  const value = order?.createdAt ? new Date(order.createdAt).getTime() : 0;
  return Number.isFinite(value) ? value : 0;
};

async function computeDashboardStats() {
  const [orders, products] = await Promise.all([
    orderRepository.list(),
    catalogRepository.listAdmin({})
  ]);

  const statusBreakdown = {};
  for (const status of ORDER_STATUSES) statusBreakdown[status] = 0;

  let awaitingProcessing = 0;
  let inProgress = 0;
  let completed = 0;
  let cancelled = 0;

  for (const order of orders) {
    if (Object.prototype.hasOwnProperty.call(statusBreakdown, order.status)) {
      statusBreakdown[order.status] += 1;
    }
    if (order.status === 'placed' && !['payment_pending', 'payment_failed'].includes(order.status)
      && !['simulated_pending', 'simulated_failed'].includes(order.payment?.status)) {
      awaitingProcessing += 1;
    } else if (['confirmed', 'packing', 'out_for_delivery'].includes(order.status)) {
      inProgress += 1;
    } else if (order.status === 'delivered') {
      completed += 1;
    } else if (order.status === 'cancelled') {
      cancelled += 1;
    }
  }

  const totalOrders = orders.length;
  const totalProducts = products.length;
  const lowStockCount = products.filter((p) => p.status !== 'in_stock').length;

  let revenue = 0;
  for (const order of orders) {
    const unpaid = ['payment_pending', 'payment_failed'].includes(order.status)
      || ['simulated_pending', 'simulated_failed'].includes(order.payment?.status);
    if (order.status !== 'cancelled' && !unpaid) {
      revenue += Number(order.totalGhs) || 0;
    }
  }

  const sortedOrders = [...orders].sort((a, b) => recencyTime(b) - recencyTime(a));
  const recentOrders = sortedOrders.slice(0, 5);

  const quantityByProduct = new Map();
  for (const order of orders) {
    const unpaid = ['payment_pending', 'payment_failed'].includes(order.status)
      || ['simulated_pending', 'simulated_failed'].includes(order.payment?.status);
    if (order.status === 'cancelled' || unpaid) continue;
    for (const item of order.items ?? []) {
      quantityByProduct.set(item.productId, (quantityByProduct.get(item.productId) || 0) + item.quantity);
    }
  }
  const productNames = new Map(products.map((p) => [p.id, p.name]));
  const popularProducts = [...quantityByProduct.entries()]
    .map(([id, quantity]) => ({ id, name: productNames.get(id) ?? id, quantity }))
    .sort((a, b) => b.quantity - a.quantity || String(a.name).localeCompare(String(b.name)))
    .slice(0, 5);

  return {
    totalOrders,
    awaitingProcessing,
    inProgress,
    completed,
    cancelled,
    totalProducts,
    lowStockCount,
    revenue,
    recentOrders,
    popularProducts,
    statusBreakdown
  };
}

export const getDashboard = asyncHandler(async (_req, res) => {
  const stats = await computeDashboardStats();
  sendSuccess(res, {
    data: stats,
    meta: {
      calculated: true,
      note: 'Demo statistics are calculated from the prototype data only.'
    }
  });
});
