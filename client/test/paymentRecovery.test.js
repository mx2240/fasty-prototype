import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  clearPaymentRecovery,
  createRecoveryCheckoutKey,
  createRecoveryPaymentKey,
  paymentRecoveryKey,
  readPaymentRecovery,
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
    orderNumber: 'FST-20261229-A1B2C3',
    paymentKey,
    stateVersion: 0,
    phase: 'payment'
  });
  assert.equal(readPaymentRecovery('another-customer'), null);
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

test('terminal cleanup removes the customer-scoped recovery record', () => {
  installSessionStorage();
  const customerId = 'customer-demo-3';
  storePaymentRecovery(customerId, {
    checkoutKey: 'checkout-key-87654321',
    paymentKey: 'checkout-key-87654321-payment',
    orderNumber: 'FST-20261229-F6A7B8C',
    stateVersion: 1,
    phase: 'terminal'
  });
  clearPaymentRecovery(customerId);
  assert.equal(readPaymentRecovery(customerId), null);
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
  assert.match(source, /createRecoveryCheckoutKey/);
  assert.match(source, /createRecoveryPaymentKey/);
  assert.match(source, /clearPaymentRecovery/);
});
