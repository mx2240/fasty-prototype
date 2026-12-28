import mongoose from 'mongoose';

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    category: { type: String, required: true, trim: true },
    unit: { type: String, required: true, trim: true, maxlength: 40 },
    priceGhs: { type: Number, required: true, min: 0 },
    stock: { type: Number, required: true, min: 0, default: 0 },
    sku: { type: String, default: '' },
    barcode: { type: String, default: '', trim: true, match: /^\d{8,14}$/ },
    reserved: { type: Number, default: 0, min: 0 },
    lowStockThreshold: { type: Number, default: 5, min: 0 },
    image: { type: String, default: '' },
    shelfLocation: { type: String, default: '' },
    emoji: { type: String, default: '🛒' },
    accent: { type: String, default: '#FCE7F3' },
    origin: { type: String, default: 'Kumasi, Ghana' },
    description: { type: String, default: '' },
    isActive: { type: Boolean, default: true }
  },
  { timestamps: true }
);

productSchema.index(
  { barcode: 1 },
  { unique: true, partialFilterExpression: { barcode: { $type: 'string', $gt: '' } } }
);

export const Product = mongoose.model('Product', productSchema);
