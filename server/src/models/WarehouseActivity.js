import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  orderNumber: { type: String, default: '' },
  productId: { type: String, default: '' },
  type: { type: String, required: true },
  message: { type: String, required: true },
  userId: { type: String, required: true },
  userName: { type: String, required: true },
  metadata: { type: mongoose.Schema.Types.Mixed, default: {} }
}, { timestamps: true });

export const WarehouseActivity = mongoose.model('WarehouseActivity', schema);
