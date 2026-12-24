import { promotionRepository } from '../repositories/promotionRepository.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { notFound } from '../utils/ApiError.js';

export const listPromotions = asyncHandler(async (_req, res) => {
  const promotions = await promotionRepository.list();
  sendSuccess(res, { data: promotions, meta: { count: promotions.length } });
});

export const getPromotion = asyncHandler(async (req, res) => {
  const promotion = await promotionRepository.findById(req.validated.params.id);
  if (!promotion) throw notFound('Promotion not found');
  sendSuccess(res, { data: promotion });
});

export const createPromotion = asyncHandler(async (req, res) => {
  const promotion = await promotionRepository.create(req.validated.body);
  sendSuccess(res, { message: 'Promotion created', data: promotion, statusCode: 201 });
});

export const updatePromotion = asyncHandler(async (req, res) => {
  const promotion = await promotionRepository.update(req.validated.params.id, req.validated.body);
  if (!promotion) throw notFound('Promotion not found');
  sendSuccess(res, { data: promotion });
});

export const togglePromotion = asyncHandler(async (req, res) => {
  const id = req.validated.params.id;
  const current = await promotionRepository.findById(id);
  if (!current) throw notFound('Promotion not found');
  const promotion = await promotionRepository.setActive(id, current.isActive !== true);
  sendSuccess(res, {
    data: promotion,
    message: promotion.isActive ? 'Promotion activated' : 'Promotion deactivated'
  });
});
