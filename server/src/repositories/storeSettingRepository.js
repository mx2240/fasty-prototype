import { env } from '../config/env.js';
import { StoreSetting } from '../models/StoreSetting.js';
import { memoryStore } from './memoryStore.js';
import { notFound } from '../utils/ApiError.js';

const DEFAULT_STORE_SETTINGS = {
  key: 'store-settings',
  storeName: 'FASTY Prototype',
  currency: 'GHS',
  deliveryFeeGhs: 12,
  isOpen: true,
  hero: {
    badgeText: 'Kumasi launch · Interactive prototype',
    headline: 'Fresh groceries,',
    highlightedHeadline: 'moving at FASTY speed.',
    description: 'Explore a fictional Kumasi grocery catalogue, build your basket and place a simulated order. A clean, modern shopping experience built for the next stage of FASTY.',
    primaryButtonText: 'Shop groceries',
    primaryButtonDestination: '/shop',
    secondaryButtonText: 'How the demo works',
    secondaryButtonDestination: '#demo-flow',
    image: '',
    isActive: true
  }
};

export const storeSettingRepository = {
  async get() {
    if (env.dbMode === 'mongodb') {
      let doc = await StoreSetting.findOne({}).lean();
      if (!doc) {
        await StoreSetting.create(DEFAULT_STORE_SETTINGS);
        doc = await StoreSetting.findOne({}).lean();
      }
      return doc ? { ...doc, id: String(doc._id ?? doc.id) } : null;
    }
    const record = memoryStore.storeSettings[0];
    return record ? { ...record } : null;
  },

  async update(patch) {
    if (env.dbMode === 'mongodb') {
      const doc = await StoreSetting.findOneAndUpdate(
        { key: 'store-settings' },
        { $set: patch },
        { new: true, runValidators: true }
      ).lean();
      if (doc) return { ...doc, id: String(doc._id ?? doc.id) };
      await StoreSetting.create({ ...DEFAULT_STORE_SETTINGS, ...patch });
      return this.get();
    }
    const record = memoryStore.storeSettings[0];
    if (!record) throw notFound('Store settings not found');
    Object.assign(record, patch);
    return { ...record };
  },
  async getHero() {
    const settings = await this.get();
    return { ...DEFAULT_STORE_SETTINGS.hero, ...(settings?.hero || {}) };
  },

  async updateHero(patch) {
    if (env.dbMode === 'mongodb') {
      const existing = await StoreSetting.findOne({ key: 'store-settings' }).lean();
      const currentHero = { ...DEFAULT_STORE_SETTINGS.hero, ...(existing?.hero || {}) };
      const doc = await StoreSetting.findOneAndUpdate(
        { key: 'store-settings' },
        { $set: { hero: { ...currentHero, ...patch } } },
        { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
      ).lean();
      return { ...DEFAULT_STORE_SETTINGS.hero, ...(doc?.hero || {}) };
    }
    const record = memoryStore.storeSettings[0];
    if (!record) throw notFound('Store settings not found');
    record.hero = { ...DEFAULT_STORE_SETTINGS.hero, ...(record.hero || {}), ...patch };
    return { ...record.hero };
  }
};
