import { env } from '../config/env.js';
import { ThemeSetting } from '../models/ThemeSetting.js';
import { memoryStore } from './memoryStore.js';

export const themeRepository = {
  async getActive() {
    if (env.dbMode === 'mongodb') {
      const doc = await ThemeSetting.findOne({ key: 'active-theme' }).lean();
      return doc
        ? { themeId: doc.themeId, updatedBy: doc.updatedBy, updatedAt: doc.updatedAt }
        : null;
    }
    return {
      themeId: memoryStore.theme.themeId,
      updatedBy: memoryStore.theme.updatedBy,
      updatedAt: memoryStore.theme.updatedAt
    };
  },

  async saveActive(themeId, updatedBy) {
    const now = new Date();
    if (env.dbMode === 'mongodb') {
      const doc = await ThemeSetting.findOneAndUpdate(
        { key: 'active-theme' },
        { $set: { themeId, updatedBy } },
        { new: true, upsert: true, runValidators: true }
      ).lean();
      return { themeId: doc.themeId, updatedBy: doc.updatedBy, updatedAt: doc.updatedAt };
    }
    memoryStore.theme = { key: 'active-theme', themeId, updatedBy, updatedAt: now };
    return { themeId, updatedBy, updatedAt: now };
  }
};
