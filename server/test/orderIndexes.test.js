import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Order } from '../src/models/Order.js';
import { PaymentAttempt } from '../src/models/PaymentAttempt.js';
import {
  getPaymentAttemptCompatibility,
  getReservationState,
  hasEstablishedActiveReservation
} from '../src/utils/paymentCompatibility.js';

const indexes = new Map(Order.schema.indexes().map(([key, options]) => [options.name, { key, options }]));

function assertNonEmptyStringFilter(indexName, path) {
  const definition = indexes.get(indexName);
  assert.ok(definition, `${indexName} must be declared`);
  assert.deepEqual(definition.key, { [path]: 1 });
  assert.equal(definition.options.unique, true);
  assert.deepEqual(definition.options.partialFilterExpression, {
    [path]: { $type: 'string', $gt: '' }
  });
}

describe('Order unique delivery indexes', () => {
  it('indexes valid non-empty string bag IDs and excludes empty or missing IDs', () => {
    assertNonEmptyStringFilter('unique_delivery_bag_id', 'warehouse.bags.bagId');

    const included = (value) => typeof value === 'string' && value > '';
    assert.equal(included('BAG-ORDER-01'), true);
    assert.equal(included(''), false);
    assert.equal(included(undefined), false);
    assert.equal(included(null), false);
  });

  it('keeps valid bag IDs unique', () => {
    const definition = indexes.get('unique_delivery_bag_id');
    assert.equal(definition.options.unique, true);
    assert.equal(definition.options.name, 'unique_delivery_bag_id');
    assert.deepEqual(definition.key, { 'warehouse.bags.bagId': 1 });
  });

  it('uses the same supported non-empty string predicate for bag QR references', () => {
    assertNonEmptyStringFilter(
      'unique_delivery_bag_qr_reference',
      'warehouse.bags.qrReference'
    );
  });
});

const paymentIndexes = new Map(
  PaymentAttempt.schema.indexes().map(([key, options]) => [options.name, { key, options }])
);

describe('PaymentAttempt persistence foundations', () => {
  const validAttempt = () => new PaymentAttempt({
    attemptId: 'payatt-1',
    orderNumber: 'FST-20261229-ABC123',
    customerId: 'customer-1',
    paymentMethod: 'momo_mtn_simulated',
    status: 'simulated_pending',
    paymentReference: 'SIM-ABC12345',
    idempotencyKey: 'payment-key-1',
    requestPayloadHash: 'hash-1',
    amountGhs: 42.5
  });

  it('validates the persistent attempt contract and defaults current state', async () => {
    const attempt = validAttempt();
    await attempt.validate();
    assert.equal(attempt.isCurrent, true);
    assert.equal(attempt.currency, 'GHS');
  });

  it('rejects empty payment references and unknown attempt states', async () => {
    const emptyReference = validAttempt();
    emptyReference.paymentReference = '';
    await assert.rejects(emptyReference.validate());

    const unknownState = validAttempt();
    unknownState.status = 'not_a_payment_state';
    await assert.rejects(unknownState.validate());
  });

  it('protects identity fields and payload hashes', async () => {
    for (const field of ['attemptId', 'orderNumber', 'customerId']) {
      assert.equal(PaymentAttempt.schema.path(field).options.immutable, true);
    }
    assert.equal(PaymentAttempt.schema.path('requestPayloadHash').options.select, false);

    const attempt = validAttempt();
    await attempt.validate();
    const serialized = attempt.toObject();
    assert.equal(serialized.requestPayloadHash, undefined);
    assert.equal(attempt.get('requestPayloadHash'), 'hash-1');
  });

  it('enforces valid terminal metadata combinations', async () => {
    const pending = validAttempt();
    pending.completedAt = new Date();
    await assert.rejects(pending.validate());

    const paid = validAttempt();
    paid.status = 'simulated_paid';
    paid.failureReason = 'unexpected';
    await assert.rejects(paid.validate());

    const failed = validAttempt();
    failed.status = 'simulated_failed';
    await assert.rejects(failed.validate());
    failed.completedAt = new Date();
    failed.failureReason = 'declined';
    await failed.validate();

    const superseded = validAttempt();
    superseded.status = 'simulated_failed';
    superseded.completedAt = new Date();
    superseded.failureReason = 'declined';
    superseded.isCurrent = true;
    superseded.supersededAt = new Date();
    superseded.supersededByAttemptId = 'payatt-2';
    await assert.rejects(superseded.validate());
    superseded.isCurrent = false;
    await superseded.validate();
  });

  it('declares unique attempt IDs', () => {
    const definition = paymentIndexes.get('unique_payment_attempt_id');
    assert.ok(definition);
    assert.deepEqual(definition.key, { attemptId: 1 });
    assert.equal(definition.options.unique, true);
  });

  it('scopes idempotency uniqueness to customer and order', () => {
    const definition = paymentIndexes.get('unique_payment_attempt_idempotency');
    assert.ok(definition);
    assert.deepEqual(definition.key, {
      orderNumber: 1,
      customerId: 1,
      idempotencyKey: 1
    });
    assert.equal(definition.options.unique, true);
    assert.deepEqual(definition.options.partialFilterExpression, {
      idempotencyKey: { $type: 'string', $gt: '' }
    });
  });

  it('requires unique non-empty payment references', () => {
    const definition = paymentIndexes.get('unique_payment_reference');
    assert.ok(definition);
    assert.deepEqual(definition.key, { paymentReference: 1 });
    assert.equal(definition.options.unique, true);
    assert.deepEqual(definition.options.partialFilterExpression, {
      paymentReference: { $type: 'string', $gt: '' }
    });
  });

  it('allows at most one current attempt for an order', () => {
    const definition = paymentIndexes.get('unique_current_payment_attempt_per_order');
    assert.ok(definition);
    assert.deepEqual(definition.key, { orderNumber: 1 });
    assert.equal(definition.options.unique, true);
    assert.deepEqual(definition.options.partialFilterExpression, { isCurrent: true });
  });

  it('does not treat legacy missing reservation state as active', () => {
    const legacy = { inventoryReservedAt: new Date() };
    assert.equal(getReservationState(legacy), 'reservation_unknown');
    assert.equal(hasEstablishedActiveReservation(legacy), false);
    assert.deepEqual(getPaymentAttemptCompatibility({
      payment: { status: 'simulated_paid' }
    }), { attemptId: '', legacy: true });
  });

  it('recognizes explicit reservation state and current-attempt projection', () => {
    assert.equal(
      hasEstablishedActiveReservation({ inventoryReservation: { state: 'reserved' } }),
      true
    );
    assert.deepEqual(getPaymentAttemptCompatibility({
      payment: { currentAttemptId: 'payatt-1' }
    }), { attemptId: 'payatt-1', legacy: false });
  });

  it('keeps payment_failed available on the persisted order schema', () => {
    assert.equal(Order.schema.path('status').enumValues.includes('payment_failed'), true);
    assert.equal(Order.schema.path('payment.currentAttemptId').instance, 'String');
    assert.equal(Order.schema.path('inventoryReservation.state').options.default, undefined);
  });
});
