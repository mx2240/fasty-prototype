import { inventoryRepository } from '../repositories/inventoryRepository.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { notFound } from '../utils/ApiError.js';

export const listInventory = asyncHandler(async (req, res) => {
  const { search } = req.validated?.query ?? {};
  const items = await inventoryRepository.list({ search });
  sendSuccess(res, { data: items, meta: { count: items.length } });
});

export const getInventory = asyncHandler(async (req, res) => {
  const product = await inventoryRepository.getByProductId(req.validated.params.productId);
  if (!product) throw notFound('Product not found');
  sendSuccess(res, { data: product });
});

export const listInventoryMovements = asyncHandler(async (req, res) => {
  const movements = await inventoryRepository.movementsFor(req.validated.params.productId);
  sendSuccess(res, { data: movements, meta: { count: movements.length } });
});

export const adjustInventory = asyncHandler(async (req, res) => {
  const { productId } = req.validated.params;
  const { quantity, reason, note } = req.validated.body;
  const product = await inventoryRepository.adjust(productId, { quantity, reason, note });
  sendSuccess(res, { message: 'Stock adjusted', data: product });
});
