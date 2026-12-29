import mongoose from 'mongoose';
import { PAYMENT_STATES } from '../config/stateDefinitions.js';

const TERMINAL_PAYMENT_STATES = new Set([
  'simulated_paid',
  'simulated_failed',
  'refunded',
  'cod_collected'
]);

const IMMUTABLE_IDENTITY_FIELDS = ['attemptId', 'orderNumber', 'customerId'];

function hasValue(value) {
  return value !== undefined && value !== null && value !== '';
}

function validateAttemptMetadata(attempt) {
  const { status, isCurrent, completedAt, failureReason, supersededAt, supersededByAttemptId } = attempt;
  const hasFailureReason = typeof failureReason === 'string' && failureReason.trim() !== '';
  const hasSupersession = hasValue(supersededAt) || hasValue(supersededByAttemptId);

  if (status === 'simulated_pending'
    && (hasValue(completedAt) || hasFailureReason || hasSupersession)) {
    throw new Error('simulated_pending attempts cannot contain terminal metadata');
  }

  if (status === 'simulated_paid' && (hasFailureReason || hasSupersession)) {
    throw new Error('simulated_paid attempts cannot contain failure or supersession metadata');
  }

  if (status === 'simulated_failed' && (!hasValue(completedAt) || !hasFailureReason)) {
    throw new Error('simulated_failed attempts require completedAt and failureReason');
  }

  if (!TERMINAL_PAYMENT_STATES.has(status)
    && (hasValue(completedAt) || hasFailureReason || hasSupersession)) {
    throw new Error('Non-terminal attempts cannot contain terminal metadata');
  }

  if (hasSupersession
    && (isCurrent || !hasValue(supersededAt) || !hasValue(supersededByAttemptId))) {
    throw new Error('Superseded attempts must be non-current and identify the replacement');
  }
}

function changedImmutableField(update, field) {
  if (!update || typeof update !== 'object') return false;
  if (Object.hasOwn(update, field) || Object.hasOwn(update, `$${field}`)) return true;
  return ['$set', '$setOnInsert', '$unset', '$inc', '$rename'].some((operator) => (
    Object.hasOwn(update[operator] || {}, field)
    || Object.hasOwn(update[operator] || {}, `_${field}`)
  ));
}

/**
 * Durable payment-attempt history. Order.payment remains the API compatibility
 * projection; this collection is authoritative for attempt identity,
 * idempotency, and payment references.
 */
const paymentAttemptSchema = new mongoose.Schema(
  {
    attemptId: {
      type: String,
      required: true,
      immutable: true,
      trim: true,
      minlength: 1,
      maxlength: 120
    },
    orderNumber: {
      type: String,
      required: true,
      immutable: true,
      trim: true
    },
    customerId: {
      type: String,
      required: true,
      immutable: true,
      trim: true
    },
    paymentMethod: {
      type: String,
      required: true,
      trim: true
    },
    status: {
      type: String,
      enum: PAYMENT_STATES,
      required: true
    },
    paymentReference: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 180
    },
    idempotencyKey: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 120
    },
    requestPayloadHash: {
      type: String,
      required: true,
      select: false,
      trim: true,
      minlength: 1,
      maxlength: 128
    },
    amountGhs: {
      type: Number,
      required: true,
      min: 0
    },
    currency: {
      type: String,
      required: true,
      default: 'GHS',
      enum: ['GHS']
    },
    isCurrent: {
      type: Boolean,
      required: true,
      default: true
    },
    completedAt: Date,
    failureReason: {
      type: String,
      default: '',
      maxlength: 300
    },
    supersededAt: Date,
    supersededByAttemptId: {
      type: String,
      default: ''
    }
  },
  {
    collection: 'payment_attempts',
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

paymentAttemptSchema.pre('validate', function validateMetadata() {
  validateAttemptMetadata(this);
});

// Mongoose immutable paths are protected for normal document saves and the
// standard update helpers. Raw collection operations and replacement updates
// performed outside this model can bypass this guard. Query-based metadata
// updates also do not run this document-level consistency hook, even with
// runValidators enabled. A later repository stage must therefore load and
// validate the complete attempt before metadata updates, or use an atomic
// update predicate that encodes these same invariants.
paymentAttemptSchema.pre(
  ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace'],
  function rejectIdentityUpdate(next) {
    const update = this.getUpdate();
    if (IMMUTABLE_IDENTITY_FIELDS.some((field) => changedImmutableField(update, field))) {
      return next(new Error('PaymentAttempt identity and ownership fields are immutable'));
    }
    return next();
  }
);

paymentAttemptSchema.index(
  { attemptId: 1 },
  { unique: true, name: 'unique_payment_attempt_id' }
);
paymentAttemptSchema.index(
  { orderNumber: 1, customerId: 1, idempotencyKey: 1 },
  {
    unique: true,
    name: 'unique_payment_attempt_idempotency',
    partialFilterExpression: {
      idempotencyKey: { $type: 'string', $gt: '' }
    }
  }
);
paymentAttemptSchema.index(
  { paymentReference: 1 },
  {
    unique: true,
    name: 'unique_payment_reference',
    partialFilterExpression: {
      paymentReference: { $type: 'string', $gt: '' }
    }
  }
);
paymentAttemptSchema.index(
  { orderNumber: 1 },
  {
    unique: true,
    name: 'unique_current_payment_attempt_per_order',
    partialFilterExpression: { isCurrent: true }
  }
);

export const PaymentAttempt = mongoose.model('PaymentAttempt', paymentAttemptSchema);
