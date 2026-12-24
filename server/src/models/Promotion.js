import mongoose from 'mongoose';
import { ApiError } from '../utils/ApiError.js';

const promotionSchema = new mongoose.Schema(
  {
    code: { type: String, unique: true, trim: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, default: '' },
    discountType: {
      type: String,
      enum: ['fixed', 'percentage', 'coupon'],
      required: true
    },
    value: { type: Number, required: true, min: 0 },
    minOrderValueGhs: { type: Number, min: 0, default: 0 },
    categories: { type: [String], default: [] },
    productIds: { type: [String], default: [] },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    isActive: { type: Boolean, default: false }
  },
  { timestamps: true }
);

promotionSchema.pre('validate', function (next) {
  try {
    if (this.discountType === 'coupon' && !this.code) {
      throw new ApiError(400, 'Coupon promotion requires a code');
    }
    if (this.discountType === 'percentage' && this.value > 100) {
      throw new ApiError(400, 'Percentage discount cannot exceed 100');
    }
  } catch (err) {
    return next(err);
  }
  return next();
});

export const Promotion = mongoose.model('Promotion', promotionSchema);
