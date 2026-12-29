import mongoose from 'mongoose';
import { INVENTORY_RESERVATION_STATES } from '../config/stateDefinitions.js';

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
    ,
    sku: { type: String, default: '' },
    image: { type: String, default: '' },
    pickedQuantity: { type: Number, default: 0, min: 0 },
    pickStatus: { type: String, enum: ['pending', 'picked', 'issue'], default: 'pending' },
    issueType: { type: String, enum: ['', 'unavailable', 'damaged', 'short'], default: '' },
    issueNote: { type: String, default: '' },
    pickedAt: Date,
    pickedBy: String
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
      enum: ['placed', 'payment_pending', 'payment_failed', 'confirmed', 'packing', 'out_for_delivery', 'delivered', 'cancellation_requested', 'cancelled'],
      default: 'placed'
    },
    stateVersion: { type: Number, min: 0, default: 0 },
    payment: {
      method: { type: String, required: true, default: 'simulated' },
      status: { type: String, required: true, default: 'simulated_paid' },
      reference: { type: String, default: '' },
      simulated: { type: Boolean, default: true }
      , attemptedAt: Date
      , lastOutcome: { type: String, enum: ['', 'pending', 'success', 'failure'], default: '' }
      // Compatibility projection of the authoritative PaymentAttempt record.
      , currentAttemptId: { type: String, default: '' }
    },
    promotion: {
      promotionId: { type: String, default: '' },
      code: { type: String, default: '' },
      title: { type: String, default: '' },
      discountType: { type: String, default: '' },
      value: { type: Number, default: 0 },
      discountAmountGhs: { type: Number, default: 0, min: 0 }
    },
    discountGhs: { type: Number, default: 0, min: 0 },
    notes: { type: String, default: '' },
     isPrototype: { type: Boolean, default: true }
    ,
    inventoryReservedAt: Date,
    inventoryReleasedAt: Date,
    inventoryCommittedAt: Date,
    // Missing state is intentional for legacy orders. It must not be inferred
    // as an active reservation merely because inventoryReleasedAt is absent.
    inventoryReservation: {
      state: {
        type: String,
        enum: INVENTORY_RESERVATION_STATES
      },
      reservedAt: Date,
      releasedAt: Date,
      committedAt: Date
    },
    cancellation: {
      status: { type: String, enum: ['', 'pending', 'approved', 'rejected'], default: '' },
      reason: { type: String, default: '' },
      note: { type: String, default: '' },
      requestedBy: { type: String, default: '' },
      requestedAt: Date,
      previousLifecycleState: { type: String, default: '' },
      previousWarehouseStage: { type: String, default: '' },
      previousRiderStatus: { type: String, default: '' },
      requestVersion: { type: Number, min: 0 },
      decidedBy: { type: String, default: '' },
      decidedAt: Date,
      decisionNote: { type: String, default: '' }
    },
    warehouse: {
      stage: {
        type: String,
        enum: ['new', 'picking', 'picked', 'packing', 'packed', 'ready_dispatch', 'ready_pickup', 'collected'],
        default: 'new'
      },
      claimedBy: { type: String, default: '' },
      claimedAt: Date,
      pickingStartedAt: Date,
      pickingCompletedAt: Date,
      packingStartedAt: Date,
      packedAt: Date,
      readyAt: Date,
      handedOverAt: Date,
      pickupPin: { type: String, default: '', select: false },
      pickupPinGeneratedAt: Date,
      pickupPinUsedAt: Date,
      pickupVerifiedBy: String,
      pickupVerifiedAt: Date,
      qrReference: { type: String, default: '' },
      qrGeneratedAt: Date,
       qrVerifiedAt: Date,
       qrVerifiedBy: String,
       bags: [{
         bagId: { type: String, required: true },
         sequence: { type: Number, required: true },
         totalBags: { type: Number, min: 1 },
         qrReference: { type: String, default: '' },
         qrGeneratedAt: Date,
         warehouseQrVerifiedAt: Date,
         warehouseQrVerifiedBy: String,
         riderQrVerifiedAt: Date,
         riderQrVerifiedBy: String,
         status: { type: String, enum: ['open', 'packed'], default: 'open' },
        items: [{
          productId: String,
          quantity: { type: Number, min: 0 }
        }],
        packedBy: String,
        packedAt: Date
      }]
    },
    rider: {
      riderId: { type: String, default: '' },
      riderName: { type: String, default: '' },
      assignedAt: Date,
      status: {
        type: String,
        enum: ['', 'assigned', 'collected', 'out_for_delivery', 'delivered', 'issue'],
        default: ''
      },
      collectedAt: Date,
      deliveredAt: Date,
      deliveryPin: { type: String, default: '' },
      deliveryPinUsedAt: Date,
      qrVerifiedAt: Date,
      qrVerifiedBy: String,
      issueType: { type: String, default: '' },
      issueNote: { type: String, default: '' },
      issueAt: Date
    }
  },
  { timestamps: true }
);

// Active pickup PINs must remain unique across orders while cleared PINs are excluded.
orderSchema.index(
  { 'warehouse.pickupPin': 1 },
  {
    unique: true,
    partialFilterExpression: { 'warehouse.pickupPin': { $gt: '' } },
    name: 'unique_active_pickup_pin'
  }
);
orderSchema.index(
  { 'warehouse.bags.bagId': 1 },
  {
    unique: true,
    partialFilterExpression: { 'warehouse.bags.bagId': { $type: 'string', $gt: '' } },
    name: 'unique_delivery_bag_id'
  }
);
orderSchema.index(
  { 'warehouse.bags.qrReference': 1 },
  {
    unique: true,
    partialFilterExpression: { 'warehouse.bags.qrReference': { $type: 'string', $gt: '' } },
    name: 'unique_delivery_bag_qr_reference'
  }
);

export const Order = mongoose.model('Order', orderSchema);
