import mongoose from 'mongoose';

const heroSchema = new mongoose.Schema(
  {
    badgeText: { type: String, default: 'Kumasi launch · Interactive prototype' },
    headline: { type: String, default: 'Fresh groceries,' },
    highlightedHeadline: { type: String, default: 'moving at FASTY speed.' },
    description: { type: String, default: 'Explore a fictional Kumasi grocery catalogue, build your basket and place a simulated order. A clean, modern shopping experience built for the next stage of FASTY.' },
    primaryButtonText: { type: String, default: 'Shop groceries' },
    primaryButtonDestination: { type: String, default: '/shop' },
    secondaryButtonText: { type: String, default: 'How the demo works' },
    secondaryButtonDestination: { type: String, default: '#demo-flow' },
    image: { type: String, default: '' },
    isActive: { type: Boolean, default: true }
  },
  { _id: false }
);

const storeSettingSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'store-settings' },
    storeName: { type: String, default: 'FASTY Prototype' },
    currency: { type: String, default: 'GHS' },
    deliveryFeeGhs: { type: Number, default: 12 },
    isOpen: { type: Boolean, default: true },
    hero: { type: heroSchema, default: () => ({}) }
  }
);

export const StoreSetting = mongoose.model('StoreSetting', storeSettingSchema);
