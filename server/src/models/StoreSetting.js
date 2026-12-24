import mongoose from 'mongoose';

const storeSettingSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'store-settings' },
    storeName: { type: String, default: 'FASTY Prototype' },
    currency: { type: String, default: 'GHS' },
    deliveryFeeGhs: { type: Number, default: 12 },
    isOpen: { type: Boolean, default: true }
  }
);

export const StoreSetting = mongoose.model('StoreSetting', storeSettingSchema);
