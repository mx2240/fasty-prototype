import { riderRepository } from '../repositories/riderRepository.js';
import { warehouseRepository } from '../repositories/warehouseRepository.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listDeliveries = asyncHandler(async (req, res) => {
  const all = await warehouseRepository.listOrders();
  const status = req.validated.query.status;
  const deliveries = all.filter((order) => order.fulfilmentMethod === 'delivery')
    .filter((order) => status === 'all' || order.rider?.status === status || (status === 'ready_dispatch' && order.warehouse.stage === 'ready_dispatch'));
  sendSuccess(res, { data: deliveries, meta: { count: deliveries.length } });
});

export const assignRider = asyncHandler(async (req, res) => sendSuccess(res, {
  data: await riderRepository.assign(req.validated.params.orderNumber, req.validated.body.riderId, req.demoUser),
  message: 'Active rider assigned'
}));

export const listIssues = asyncHandler(async (_req, res) => sendSuccess(res, {
  data: await riderRepository.listIssues()
}));
