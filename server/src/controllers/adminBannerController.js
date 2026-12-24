import { bannerRepository } from '../repositories/bannerRepository.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { notFound } from '../utils/ApiError.js';

export const listBanners = asyncHandler(async (_req, res) => {
  const banners = await bannerRepository.list();
  sendSuccess(res, { data: banners, meta: { count: banners.length } });
});

export const getBanner = asyncHandler(async (req, res) => {
  const banner = await bannerRepository.findById(req.validated.params.id);
  if (!banner) throw notFound('Banner not found');
  sendSuccess(res, { data: banner });
});

export const createBanner = asyncHandler(async (req, res) => {
  const banner = await bannerRepository.create(req.validated.body);
  sendSuccess(res, { message: 'Banner created', data: banner, statusCode: 201 });
});

export const updateBanner = asyncHandler(async (req, res) => {
  const banner = await bannerRepository.update(req.validated.params.id, req.validated.body);
  if (!banner) throw notFound('Banner not found');
  sendSuccess(res, { data: banner });
});

export const toggleBanner = asyncHandler(async (req, res) => {
  const id = req.validated.params.id;
  const current = await bannerRepository.findById(id);
  if (!current) throw notFound('Banner not found');
  const banner = await bannerRepository.setActive(id, current.isActive !== true);
  sendSuccess(res, {
    data: banner,
    message: banner.isActive ? 'Banner activated' : 'Banner deactivated'
  });
});
