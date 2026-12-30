import mongoose from 'mongoose';

const IMMUTABLE_FIELDS = [
  'customerId',
  'idempotencyKey',
  'orderNumber',
  'requestPayloadHash',
  'requestHashVersion'
];

function changedImmutableField(update, field) {
  if (!update || typeof update !== 'object') return false;
  if (Object.hasOwn(update, field) || Object.hasOwn(update, `$${field}`)) return true;
  return ['$set', '$setOnInsert', '$unset', '$inc', '$rename'].some((operator) => (
    Object.hasOwn(update[operator] || {}, field)
    || Object.hasOwn(update[operator] || {}, `_${field}`)
  ));
}

/**
 * Durable, customer-scoped checkout idempotency record. A record is only
 * committed in the same transaction as the order and inventory writes it
 * describes; there is no separately committed in-progress state.
 */
const checkoutIdempotencySchema = new mongoose.Schema(
  {
    customerId: {
      type: String,
      required: true,
      immutable: true,
      trim: true,
      minlength: 1,
      maxlength: 180
    },
    idempotencyKey: {
      type: String,
      required: true,
      immutable: true,
      trim: true,
      minlength: 1,
      maxlength: 120
    },
    requestPayloadHash: {
      type: String,
      required: true,
      immutable: true,
      select: false,
      trim: true,
      minlength: 1,
      maxlength: 128
    },
    requestHashVersion: {
      type: Number,
      required: true,
      immutable: true,
      default: 1,
      min: 1
    },
    orderNumber: {
      type: String,
      required: true,
      immutable: true,
      trim: true,
      minlength: 1,
      maxlength: 120
    }
  },
  {
    collection: 'checkout_idempotency',
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.requestPayloadHash;
        return ret;
      }
    },
    toObject: {
      transform(_doc, ret) {
        delete ret.requestPayloadHash;
        return ret;
      }
    }
  }
);

checkoutIdempotencySchema.pre(
  ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace'],
  function rejectIdentityUpdate() {
    const update = this.getUpdate();
    if (IMMUTABLE_FIELDS.some((field) => changedImmutableField(update, field))) {
      throw new Error('CheckoutIdempotency identity and request fields are immutable');
    }
  }
);

checkoutIdempotencySchema.index(
  { customerId: 1, idempotencyKey: 1 },
  { unique: true, name: 'unique_checkout_idempotency' }
);

export const CheckoutIdempotency = mongoose.model(
  'CheckoutIdempotency',
  checkoutIdempotencySchema
);
