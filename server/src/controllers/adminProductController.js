import { catalogRepository } from '../repositories/catalogRepository.js';
import { productView } from '../utils/availability.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { notFound } from '../utils/ApiError.js';

export const listAdminProducts = asyncHandler(async (req, res) => {
  const { search, category } = req.validated?.query ?? {};
  const products = await catalogRepository.listAdmin({ search, category });
  sendSuccess(res, { data: products, meta: { count: products.length } });
});

export const createAdminProduct = asyncHandler(async (req, res) => {
  const product = await catalogRepository.createProduct(req.validated.body);
  sendSuccess(res, {
    message: 'Product created',
    data: product,
    statusCode: 201
  });
});

export const getAdminProduct = asyncHandler(async (req, res) => {
  const product = await catalogRepository.findById(req.validated.params.id);
  if (!product) throw notFound('Product not found');
  sendSuccess(res, { data: productView(product) });
});

export const updateAdminProduct = asyncHandler(async (req, res) => {
  const product = await catalogRepository.updateProduct(req.validated.params.id, req.validated.body);
  sendSuccess(res, { data: product });
});

export const toggleAdminProduct = asyncHandler(async (req, res) => {
  const id = req.validated.params.id;
  const current = await catalogRepository.findById(id);
  if (!current) throw notFound('Product not found');
  const product = await catalogRepository.updateProduct(id, {
    isActive: current.isActive !== true
  });
  sendSuccess(res, {
    data: product,
    message: product.isActive ? 'Product activated' : 'Product deactivated'
  });
});
