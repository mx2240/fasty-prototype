import mongoose from 'mongoose';
import { THEME_IDS, DEFAULT_THEME_ID } from '../../../shared/themePresets.js';

const themeSettingSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'active-theme' },
    themeId: { type: String, required: true, enum: THEME_IDS, default: DEFAULT_THEME_ID },
    updatedBy: { type: String, default: 'system' }
  },
  { timestamps: true }
);

export const ThemeSetting = mongoose.model('ThemeSetting', themeSettingSchema);
