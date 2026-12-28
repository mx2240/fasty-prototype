import { riderRepository } from '../repositories/riderRepository.js';
import { warehouseRepository } from '../repositories/warehouseRepository.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { notFound } from '../utils/ApiError.js';

export const overview = asyncHandler(async (req, res) => {
  const orders = await riderRepository.listAssigned(req.demoUser.id);
  const available = await riderRepository.listAvailable();
  const count = (status) => orders.filter((order) => order.rider.status === status).length;
  const allowedOrders = new Set(orders.map((order) => order.orderNumber));
  sendSuccess(res, {
    data: {
      assigned: orders,
      available,
      counts: {
        assigned: count('assigned'),
        awaitingCollection: count('assigned'),
        outForDelivery: count('collected'),
        completed: count('delivered'),
        issues: count('issue')
      },
      recentActivity: (await warehouseRepository.listActivity({ limit: 100 }))
        .filter((item) => allowedOrders.has(item.orderNumber))
        .slice(0, 10)
    },
    meta: { prototype: true, note: 'Rider data is simulated; no GPS tracking is active.' }
  });
});

export const listAvailableOrders = asyncHandler(async (_req, res) => {
  const orders = await riderRepository.listAvailable();
  sendSuccess(res, { data: orders, meta: { count: orders.length } });
});

export const claimOrder = asyncHandler(async (req, res) => sendSuccess(res, {
  data: await riderRepository.claim(req.validated.params.orderNumber, req.demoUser),
  message: 'Order claimed successfully'
}));

export const listDeliveries = asyncHandler(async (req, res) => {
  const deliveries = await riderRepository.listAssigned(req.demoUser.id, req.validated.query);
  sendSuccess(res, { data: deliveries, meta: { count: deliveries.length } });
});

export const getDelivery = asyncHandler(async (req, res) => {
  const order = await riderRepository.get(req.validated.params.orderNumber);
  if (!order) throw notFound('Delivery not found');
  if (order.rider?.riderId !== req.demoUser.id) throw notFound('Delivery not found');
  delete order.rider.deliveryPin;
  sendSuccess(res, { data: order });
});

export const collect = asyncHandler(async (req, res) => sendSuccess(res, {
  data: await riderRepository.collect(req.validated.params.orderNumber, req.demoUser.id, req.validated.body.bagIds, req.demoUser, req.validated.body.qrReference),
  message: 'Verified bags collected from warehouse'
}));

export const verifyQr = asyncHandler(async (req, res) => sendSuccess(res, {
  data: await riderRepository.verifyQr(req.validated.params.orderNumber, req.demoUser.id, req.validated.body.reference, req.demoUser),
  message: 'QR code verified for the assigned delivery'
}));

export const deliver = asyncHandler(async (req, res) => sendSuccess(res, {
  data: await riderRepository.deliver(req.validated.params.orderNumber, req.demoUser.id, req.validated.body.pin, req.demoUser),
  message: 'Demo delivery completed'
}));

export const issue = asyncHandler(async (req, res) => sendSuccess(res, {
  data: await riderRepository.reportIssue(req.validated.params.orderNumber, req.demoUser.id, req.validated.body, req.demoUser),
  message: 'Delivery issue reported for admin review'
}));

export const activity = asyncHandler(async (req, res) => {
  const orders = await riderRepository.listAssigned(req.demoUser.id);
  const allowed = new Set(orders.map((order) => order.orderNumber));
  const entries = (await warehouseRepository.listActivity({ limit: 200 })).filter((item) => allowed.has(item.orderNumber));
  sendSuccess(res, { data: entries });
});
