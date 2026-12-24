import mongoose from 'mongoose';

const inventoryMovementSchema = new mongoose.Schema(
  {
    productId: { type: String, required: true },
    productName: { type: String, required: true },
    type: { type: String, enum: ['adjustment', 'restock'], required: true },
    delta: { type: Number, required: true, int: true },
    reason: { type: String, required: true },
    note: { type: String, default: '' }
  },
  { timestamps: true }
);

export const InventoryMovement = mongoose.model('InventoryMovement', inventoryMovementSchema);
