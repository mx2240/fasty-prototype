import { storeSettingRepository } from '../repositories/storeSettingRepository.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { notFound } from '../utils/ApiError.js';

export const getSettings = asyncHandler(async (_req, res) => {
  const settings = await storeSettingRepository.get();
  if (!settings) throw notFound('Store settings not found');
  sendSuccess(res, { data: settings });
});

export const updateSettings = asyncHandler(async (req, res) => {
  const settings = await storeSettingRepository.update(req.validated.body);
  if (!settings) throw notFound('Store settings not found');
  sendSuccess(res, { data: settings, message: 'Settings updated' });
});

export const getHero = asyncHandler(async (_req, res) => {
  sendSuccess(res, { data: await storeSettingRepository.getHero() });
});

export const updateHero = asyncHandler(async (req, res) => {
  const hero = await storeSettingRepository.updateHero(req.validated.body);
  sendSuccess(res, { data: hero, message: 'Homepage hero updated' });
});
