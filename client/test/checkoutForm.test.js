import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FALLBACK_PAYMENT_METHODS,
  createInitialCheckoutForm,
  loadCheckoutConfig,
  updateCheckoutField,
  validateCheckoutForm,
  validatePhoneNumber
} from '../src/utils/checkoutForm.js';

const initialForm = () =>
  createInitialCheckoutForm({
    demoUser: { name: 'Ama Mensah (Sample)', phone: '+233 24 123 4567' },
    deliveryArea: 'Adum, Kumasi'
  });

test('checkout fields update independently and preserve existing values', () => {
  const form = initialForm();
  const named = updateCheckoutField(form, 'customerName', 'Kwame Boateng');
  const edited = updateCheckoutField(named, 'customerPhone', '024 123 4567');

  assert.equal(edited.customerName, 'Kwame Boateng');
  assert.equal(edited.customerPhone, '024 123 4567');
  assert.equal(edited.deliveryArea, 'Adum, Kumasi');
  assert.equal(edited.paymentMethod, FALLBACK_PAYMENT_METHODS[0].id);
});

test('checkout validation accepts Ghanaian and international phone formats', () => {
  assert.equal(validatePhoneNumber('024 123 4567'), '');
  assert.equal(validatePhoneNumber('+233 24 123 4567'), '');
  assert.equal(validatePhoneNumber('+44 20 7946 0958'), '');
  assert.match(validatePhoneNumber('not a phone'), /valid phone number|digits/i);
});

test('checkout validation covers customer, delivery, payment and basket requirements', () => {
  const errors = validateCheckoutForm({
    form: { ...initialForm(), customerName: '', customerPhone: '', deliveryAddress: '', paymentMethod: '' },
    lines: []
  });

  assert.ok(errors.customerName);
  assert.ok(errors.customerPhone);
  assert.ok(errors.deliveryAddress);
  assert.ok(errors.paymentMethod);
  assert.ok(errors.items);
});

test('switching payment methods does not change customer or delivery fields', () => {
  const form = initialForm();
  const switched = updateCheckoutField(form, 'paymentMethod', 'card_simulated');

  assert.equal(switched.paymentMethod, 'card_simulated');
  assert.equal(switched.customerName, form.customerName);
  assert.equal(switched.customerPhone, form.customerPhone);
  assert.equal(switched.deliveryArea, form.deliveryArea);
});

test('payment configuration resolves on success and falls back on failure', async () => {
  const success = await loadCheckoutConfig(async () => ({
    data: { paymentMethods: [{ id: 'demo_method', label: 'Demo method' }] }
  }));
  assert.equal(success.config.paymentMethods[0].id, 'demo_method');
  assert.equal(success.error, null);

  const failure = await loadCheckoutConfig(async () => {
    throw new Error('configuration unavailable');
  });
  assert.equal(failure.config.paymentMethods.length, FALLBACK_PAYMENT_METHODS.length);
  assert.match(failure.error, /configuration unavailable/i);
});

test('payment configuration timeout never leaves a loading promise pending', async () => {
  const result = await loadCheckoutConfig(() => new Promise(() => {}), { timeoutMs: 5 });
  assert.equal(result.isLoadingFallback, true);
  assert.match(result.error, /timed out/i);
});
