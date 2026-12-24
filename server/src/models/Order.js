import mongoose from 'mongoose';

/**
 * Order schema reserves the workflow fields for later modules.
 * Prices and totals are calculated on the server from the sample catalogue.
 * Payment fields are explicitly simulated — no gateway or secrets.
 */
const orderItemSchema = new mongoose.Schema(
  {
    productId: { type: String, required: true },
    name: { type: String, required: true },
    unit: { type: String, default: '' },
    quantity: { type: Number, required: true, min: 1 },
    unitPriceGhs: { type: Number, required: true, min: 0 },
    lineTotalGhs: { type: Number, required: true, min: 0 }
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    orderNumber: { type: String, required: true, unique: true },
    customerId: { type: String, required: true },
    customerName: { type: String, required: true, trim: true, maxlength: 100 },
    customerPhone: { type: String, required: true, trim: true, maxlength: 30 },
    fulfilmentMethod: {
      type: String,
      enum: ['delivery', 'pickup'],
      required: true
    },
    deliveryArea: { type: String, default: '' },
    items: { type: [orderItemSchema], default: [] },
    subtotalGhs: { type: Number, required: true, min: 0 },
    deliveryFeeGhs: { type: Number, required: true, min: 0, default: 0 },
    totalGhs: { type: Number, required: true, min: 0 },
    deliveryAddress: { type: String, default: '' },
    status: {
      type: String,
      enum: ['placed', 'confirmed', 'packing', 'out_for_delivery', 'delivered', 'cancelled'],
      default: 'placed'
    },
    payment: {
      method: { type: String, required: true, default: 'simulated' },
      status: { type: String, required: true, default: 'simulated_paid' },
      reference: { type: String, default: '' },
      simulated: { type: Boolean, default: true }
    },
    notes: { type: String, default: '' },
    isPrototype: { type: Boolean, default: true }
  },
  { timestamps: true }
);

export const Order = mongoose.model('Order', orderSchema);
