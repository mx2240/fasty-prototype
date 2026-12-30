import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { normalizeApiError, isSessionExpired } from '../src/utils/apiErrors.js';
import {
  getFulfilmentLifecycle,
  getPaymentLifecycle,
  getCancellationLifecycle,
  getCustomerTimeline
} from '../src/utils/lifecycle.js';

describe('customer lifecycle separation', () => {
  it('does not advance fulfilment for pending or failed payment', () => {
    for (const status of ['payment_pending', 'payment_failed']) {
      const timeline = getCustomerTimeline({ status, payment: { status: status === 'payment_failed' ? 'simulated_failed' : 'simulated_pending' } });
      assert.equal(timeline[0].reached, true);
      assert.equal(timeline.slice(1).every((stage) => !stage.reached), true);
      assert.equal(getFulfilmentLifecycle({ status }).fulfilmentStarted, false);
    }
  });

  it('maps known payment outcomes and unknown statuses safely', () => {
    assert.equal(getPaymentLifecycle({ status: 'simulated_pending' }).outcome, 'pending');
    assert.equal(getPaymentLifecycle({ status: 'simulated_paid' }).outcome, 'success');
    assert.equal(getPaymentLifecycle({ status: 'simulated_failed' }).outcome, 'failure');
    assert.equal(getPaymentLifecycle({ status: 'unexpected_status' }).outcome, 'unknown');
    assert.equal(getFulfilmentLifecycle({ status: 'unexpected_status' }).label, 'Unknown order status');
  });

  it('maps cancellation pending, approval and rejection separately', () => {
    assert.equal(getCancellationLifecycle({ status: 'placed', cancellation: { status: 'pending' } }).status, 'pending');
    assert.equal(getCancellationLifecycle({ status: 'cancelled', cancellation: { status: 'approved' } }).status, 'approved');
    assert.equal(getCancellationLifecycle({ status: 'confirmed', cancellation: { status: 'rejected', decisionNote: 'Too late to cancel' } }).explanation, 'Too late to cancel');
  });

  it('keeps cancellation_requested and cancelled from implying fulfilment', () => {
    assert.equal(getFulfilmentLifecycle({ status: 'cancellation_requested' }).fulfilmentStarted, false);
    assert.equal(getFulfilmentLifecycle({ status: 'cancelled' }).fulfilmentStarted, false);
  });
});

describe('standardized API errors', () => {
  it('normalizes 401, 403, 404, 409 and network errors', () => {
    assert.match(normalizeApiError({ status: 401 }), /session/i);
    assert.match(normalizeApiError({ status: 403 }), /authorized|own/i);
    assert.match(normalizeApiError({ status: 404 }), /could not be found/i);
    assert.match(normalizeApiError({ status: 409, message: 'The order state changed' }), /order state changed/i);
    assert.match(normalizeApiError({ status: 0 }), /reach the FASTY API/i);
  });

  it('detects session expiry', () => {
    assert.equal(isSessionExpired({ status: 401 }), true);
    assert.equal(isSessionExpired({ status: 403 }), false);
  });
});
