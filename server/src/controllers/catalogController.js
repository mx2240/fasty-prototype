import { catalogRepository } from '../repositories/catalogRepository.js';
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
