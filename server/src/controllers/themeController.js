import { z } from 'zod';
import { THEME_IDS, THEME_PRESETS, getThemePreset } from '../../../shared/themePresets.js';
import { themeRepository } from '../repositories/themeRepository.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { notFound } from '../utils/ApiError.js';

export const updateThemeSchema = z.object({
  body: z.object({
    themeId: z.enum(THEME_IDS, { errorMap: () => ({ message: 'Unknown theme preset' }) })
  })
});

export const getTheme = asyncHandler(async (_req, res) => {
  const active = await themeRepository.getActive();
  const preset = getThemePreset(active?.themeId);
  sendSuccess(res, {
    data: {
      active: active ?? { themeId: preset.id, updatedBy: 'system', updatedAt: null },
      preset,
      presets: Object.values(THEME_PRESETS)
    }
  });
});

/** Admin-only. Persists the administrator's chosen theme preset. */
export const updateTheme = asyncHandler(async (req, res) => {
  const { themeId } = req.validated.body;
  const preset = THEME_PRESETS[themeId];
  if (!preset) throw notFound('Theme preset not found');

  const saved = await themeRepository.saveActive(themeId, req.demoUser.name);
  sendSuccess(res, {
    message: `${preset.name} saved as the active FASTY theme`,
    data: { ...saved, preset }
  });
});
