import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  clearCheckoutRecovery,
  createRecoveryCheckoutKey,
  createRecoveryPaymentKey,
  paymentRecoveryKey,
  readPaymentRecovery,
  selectCheckoutAttempt,
  storePaymentRecovery,
  updatePaymentRecovery
} from '../src/utils/paymentRecovery.js';

function installSessionStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  globalThis.window = {
    sessionStorage: {
      getItem(key) { return values.has(key) ? values.get(key) : null; },
      setItem(key, value) { values.set(key, String(value)); },
      removeItem(key) { values.delete(key); }
    }
  };
  return values;
}

test('payment recovery keys are customer-scoped and persist across simulated refresh', () => {
  installSessionStorage();
  const customerId = 'customer-demo-1';
  const checkoutKey = createRecoveryCheckoutKey();
  const paymentKey = createRecoveryPaymentKey(checkoutKey);

  storePaymentRecovery(customerId, {
    checkoutKey,
    orderNumber: 'FST-20261229-A1B2C3',
    paymentKey,
    stateVersion: 0,
    phase: 'payment'
  });

  assert.equal(paymentRecoveryKey(customerId).includes(customerId), true);
  assert.deepEqual(readPaymentRecovery(customerId), {
    customerId,
    checkoutKey,
    checkoutPayload: null,
    orderNumber: 'FST-20261229-A1B2C3',
    paymentKey,
    paymentOutcome: '',
    paymentUncertain: false,
    stateVersion: 0,
    phase: 'payment'
  });
  assert.equal(readPaymentRecovery('another-customer'), null);
});

test('checkout timeout recovery keeps the original request body and checkout key for replay', () => {
  installSessionStorage();
  const customerId = 'customer-checkout-timeout';
  const checkoutKey = 'checkout-timeout-key-123456';
  const checkoutPayload = {
    customerName: 'Demo Customer',
    customerPhone: '000-000-0000',
    fulfilmentMethod: 'pickup',
    paymentMethod: 'momo_mtn_simulated',
    items: [{ productId: 'product-demo', quantity: 1 }]
  };

  storePaymentRecovery(customerId, {
    checkoutKey,
    checkoutPayload,
    orderNumber: '',
    paymentKey: createRecoveryPaymentKey(checkoutKey),
    phase: 'checkout'
  });
  updatePaymentRecovery(customerId, { phase: 'checkout' });

  const recovered = readPaymentRecovery(customerId);
  assert.equal(recovered.checkoutKey, checkoutKey);
  assert.deepEqual(recovered.checkoutPayload, checkoutPayload);
  assert.equal(recovered.orderNumber, '');
});

test('payment key is derived once and updates do not generate a replacement key', () => {
  installSessionStorage();
  const customerId = 'customer-demo-2';
  const checkoutKey = 'checkout-key-12345678';
  const paymentKey = createRecoveryPaymentKey(checkoutKey);

  storePaymentRecovery(customerId, { checkoutKey, paymentKey, orderNumber: 'FST-20261229-C3D4E5F', stateVersion: 0, phase: 'payment' });
  updatePaymentRecovery(customerId, { stateVersion: 1, phase: 'payment' });

  const recovered = readPaymentRecovery(customerId);
  assert.equal(recovered.checkoutKey, checkoutKey);
  assert.equal(recovered.paymentKey, paymentKey);
  assert.equal(recovered.paymentKey, `${checkoutKey}-payment`);
});

test('payment timeout recovery preserves order, idempotency keys and the selected outcome', () => {
  installSessionStorage();
  const customerId = 'customer-timeout-recovery';
  const checkoutKey = 'checkout-timeout-key-123456';
  const paymentKey = createRecoveryPaymentKey(checkoutKey);

  storePaymentRecovery(customerId, {
    checkoutKey,
    orderNumber: 'FST-20261229-A1B2C3',
    paymentKey,
    paymentOutcome: 'success',
    paymentUncertain: true,
    stateVersion: 0,
    phase: 'payment'
  });
  updatePaymentRecovery(customerId, { stateVersion: 0 });

  const recovered = readPaymentRecovery(customerId);
  assert.equal(recovered.checkoutKey, checkoutKey);
  assert.equal(recovered.orderNumber, 'FST-20261229-A1B2C3');
  assert.equal(recovered.paymentKey, paymentKey);
  assert.equal(recovered.paymentOutcome, 'success');
  assert.equal(recovered.paymentUncertain, true);
});

test('explicit pending-payment resolutions receive stable, distinct operation keys', () => {
  const checkoutKey = 'checkout-key-12345678';
  const originalKey = createRecoveryPaymentKey(checkoutKey);
  const successKey = createRecoveryPaymentKey(checkoutKey, 'resolve-success');
  const failureKey = createRecoveryPaymentKey(checkoutKey, 'resolve-failure');

  assert.equal(originalKey, `${checkoutKey}-payment`);
  assert.equal(successKey, createRecoveryPaymentKey(checkoutKey, 'resolve-success'));
  assert.notEqual(successKey, originalKey);
  assert.notEqual(failureKey, originalKey);
  assert.notEqual(failureKey, successKey);
  assert.ok(successKey.length <= 120);
});

test('terminal cleanup removes recovery and resets the in-memory checkout key', () => {
  installSessionStorage();
  const customerId = 'customer-demo-3';
  storePaymentRecovery(customerId, {
    checkoutKey: 'checkout-key-87654321',
    paymentKey: 'checkout-key-87654321-payment',
    orderNumber: 'FST-20261229-F6A7B8C',
    stateVersion: 1,
    phase: 'terminal'
  });
  let checkoutKey = 'checkout-key-87654321';
  clearCheckoutRecovery(customerId, (next) => { checkoutKey = next; });
  assert.equal(readPaymentRecovery(customerId), null);
  assert.equal(checkoutKey, '');
});

test('failed payment cleanup followed by edited details creates a new checkout key', () => {
  installSessionStorage();
  const customerId = 'customer-failed-payment';
  const oldKey = 'checkout-failed-payment-123';
  storePaymentRecovery(customerId, {
    checkoutKey: oldKey,
    orderNumber: 'FST-20261229-ABC123',
    paymentOutcome: 'failure',
    phase: 'terminal'
  });

  let checkoutKey = oldKey;
  clearCheckoutRecovery(customerId, (next) => { checkoutKey = next; });
  const editedPayload = { customerName: 'Updated Customer', items: [{ productId: 'prd-rice', quantity: 2 }] };
  const attempt = selectCheckoutAttempt({
    checkoutIdempotencyKey: checkoutKey,
    recovery: readPaymentRecovery(customerId),
    payload: editedPayload,
    createKey: () => 'checkout-new-after-failure-456'
  });

  assert.equal(attempt.key, 'checkout-new-after-failure-456');
  assert.deepEqual(attempt.payload, editedPayload);
});

test('terminal failed order discovered during recovery resets key before a new checkout', () => {
  installSessionStorage();
  const customerId = 'customer-recovered-failure';
  const oldKey = 'checkout-recovered-failure-123';
  storePaymentRecovery(customerId, {
    checkoutKey: oldKey,
    orderNumber: 'FST-20261229-DEF456',
    paymentOutcome: 'failure',
    phase: 'terminal'
  });
  let checkoutKey = oldKey;

  // Mirrors terminal recovery discovery in CheckoutPage before a later submission.
  clearCheckoutRecovery(customerId, (next) => { checkoutKey = next; });
  const attempt = selectCheckoutAttempt({
    checkoutIdempotencyKey: checkoutKey,
    recovery: readPaymentRecovery(customerId),
    payload: { customerName: 'Next Order' },
    createKey: () => 'checkout-after-terminal-recovery-789'
  });
  assert.equal(attempt.key, 'checkout-after-terminal-recovery-789');
});

test('timeout retry and active checkout recovery reuse the original key and immutable payload', () => {
  const originalPayload = {
    customerName: 'Original Customer',
    deliveryAddress: 'Original sample address',
    items: [{ productId: 'prd-plantain', quantity: 1 }]
  };
  const recovery = {
    checkoutKey: 'checkout-timeout-original-123',
    checkoutPayload: originalPayload,
    orderNumber: ''
  };
  const editedLivePayload = {
    customerName: 'Edited Customer',
    deliveryAddress: 'Different address',
    items: [{ productId: 'prd-rice', quantity: 3 }]
  };
  const attempt = selectCheckoutAttempt({
    checkoutIdempotencyKey: recovery.checkoutKey,
    recovery,
    payload: editedLivePayload,
    createKey: () => 'unexpected-new-key'
  });

  assert.equal(attempt.key, recovery.checkoutKey);
  assert.equal(attempt.payload, originalPayload);
  assert.deepEqual(attempt.payload, originalPayload);
});

test('successful checkout cleanup makes the next checkout use a distinct key', () => {
  installSessionStorage();
  const customerId = 'customer-consecutive-success';
  const previousKey = 'checkout-success-previous-123';
  storePaymentRecovery(customerId, {
    checkoutKey: previousKey,
    orderNumber: 'FST-20261229-987ABC',
    phase: 'terminal'
  });
  let checkoutKey = previousKey;
  clearCheckoutRecovery(customerId, (next) => { checkoutKey = next; });
  const next = selectCheckoutAttempt({
    checkoutIdempotencyKey: checkoutKey,
    recovery: readPaymentRecovery(customerId),
    payload: { items: [{ productId: 'prd-plantain', quantity: 1 }] },
    createKey: () => 'checkout-success-next-456'
  });
  assert.notEqual(next.key, previousKey);
  assert.equal(next.key, 'checkout-success-next-456');
});

test('checkout source has no hardcoded success and exposes three explicit outcomes', () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
  const source = readFileSync(join(root, 'pages/CheckoutPage.jsx'), 'utf8');

  assert.doesNotMatch(source, /outcome:\s*['"]success['"]/);
  assert.match(source, /Simulate success/);
  assert.match(source, /Simulate pending/);
  assert.match(source, /Simulate failure/);
  assert.match(source, /outcome:\s*selectedPaymentOutcome/);
  assert.match(source, /if \(isSubmitting\) return/);
  assert.match(source, /disabled=\{isSubmitting \|\| lines\.length === 0\}/);
});

test('checkout source reuses persisted checkout and payment keys and cleans terminal state', () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
  const source = readFileSync(join(root, 'pages/CheckoutPage.jsx'), 'utf8');

  assert.match(source, /readPaymentRecovery/);
  assert.match(source, /existingRecovery\?\.orderNumber/);
  assert.match(source, /selectCheckoutAttempt/);
  assert.match(source, /createRecoveryPaymentKey/);
  assert.match(source, /clearCheckoutRecovery/);
});
