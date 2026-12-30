import mongoose from 'mongoose';
import { ApiError } from '../utils/ApiError.js';

const promotionSchema = new mongoose.Schema(
  {
    code: { type: String, trim: true, uppercase: true, sparse: true, unique: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, default: '' },
    discountType: {
      type: String,
      enum: ['fixed', 'percentage', 'coupon'],
      required: true
    },
    value: { type: Number, required: true, min: 0 },
    minOrderValueGhs: { type: Number, min: 0, default: 0 },
    usageLimit: {
      type: Number,
      min: 1,
      validate: { validator: Number.isInteger, message: 'Usage limit must be a whole number' }
    },
    usageCount: {
      type: Number,
      min: 0,
      default: 0,
      validate: { validator: Number.isInteger, message: 'Usage count must be a whole number' }
    },
    categories: { type: [String], default: [] },
    productIds: { type: [String], default: [] },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    isActive: { type: Boolean, default: false }
  },
  { timestamps: true }
);

// Mongoose 9 validate hooks do not receive a `next` callback; throw ApiError directly.
promotionSchema.pre('validate', function () {
  if (!this.code) this.code = undefined;
  if (this.discountType === 'coupon' && !this.code) {
    throw new ApiError(400, 'Coupon promotion requires a code');
  }
  if (this.discountType === 'percentage' && this.value > 100) {
    throw new ApiError(400, 'Percentage discount cannot exceed 100');
  }
  if (this.startDate && this.endDate && this.endDate < this.startDate) {
    throw new ApiError(400, 'Promotion end date must be on or after the start date');
  }
});

export const Promotion = mongoose.model('Promotion', promotionSchema);
