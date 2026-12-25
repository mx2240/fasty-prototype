import { catalogRepository } from '../repositories/catalogRepository.js';
import { promotionRepository } from '../repositories/promotionRepository.js';
import { bannerRepository } from '../repositories/bannerRepository.js';
import { storeSettingRepository } from '../repositories/storeSettingRepository.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { notFound } from '../utils/ApiError.js';

export const getProducts = asyncHandler(async (req, res) => {
  const { category, search } = req.validated.query;
  const products = await catalogRepository.list({ category, search });
  sendSuccess(res, {
    data: products,
    meta: { count: products.length, currency: 'GHS' }
  });
});

export const getCategories = asyncHandler(async (_req, res) => {
  const categories = await catalogRepository.listCategories();
  sendSuccess(res, { data: categories });
});

export const getProductById = asyncHandler(async (req, res) => {
  const product = await catalogRepository.findById(req.validated.params.id);
  if (!product) throw notFound('Product not found');
  sendSuccess(res, { data: product });
});

/** Public storefront promotions: active and non-expired only. */
export const getStorefrontPromotions = asyncHandler(async (_req, res) => {
  const promotions = await promotionRepository.listActive();
  sendSuccess(res, { data: promotions, meta: { count: promotions.length } });
});

/** Public storefront banners: active and non-expired only. */
export const getStorefrontBanners = asyncHandler(async (_req, res) => {
  const banners = await bannerRepository.listActive();
  sendSuccess(res, { data: banners, meta: { count: banners.length } });
});

/** Public hero settings contain only customer-facing presentation fields. */
export const getStorefrontHero = asyncHandler(async (_req, res) => {
  sendSuccess(res, { data: await storeSettingRepository.getHero() });
});
