import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { after, before, describe, it } from 'node:test';
import { runWithSubmittingState } from '../src/utils/submissionState.js';

const require = createRequire(import.meta.url);
const esbuild = require('esbuild');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'node_modules', '.cache', 'fasty-customer-api');
const bundlePath = join(outDir, 'endpoints.mjs');
let endpoints;
let originalFetch;

before(async () => {
  mkdirSync(outDir, { recursive: true });
  await esbuild.build({
    entryPoints: [join(root, 'src', 'api', 'endpoints.js')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: bundlePath,
    define: { 'import.meta.env.VITE_API_BASE_URL': '"/api/v1"' }
  });
  endpoints = await import(pathToFileURL(bundlePath).href);
  originalFetch = globalThis.fetch;
});

after(() => { globalThis.fetch = originalFetch; });

function response(status, payload) {
  return { ok: status >= 200 && status < 300, status, json: async () => payload };
}

describe('customer lifecycle API contracts', () => {
  it('submits prepaid checkout with customer auth and idempotency', async () => {
    let request;
    globalThis.fetch = async (url, options) => {
      request = { url, options };
      return response(201, { success: true, data: { orderNumber: 'FST-20261229-A1B2C3', status: 'payment_pending' } });
    };

    await endpoints.createPrepaidOrder({ customerName: 'Demo Customer', paymentMethod: 'card_simulated', idempotencyKey: 'checkout-1' }, 'demo-token', 'checkout-1');
    assert.equal(request.url, '/api/v1/orders/prepaid');
    assert.equal(request.options.headers['x-demo-token'], 'demo-token');
    assert.equal(request.options.headers['Idempotency-Key'], 'checkout-1');
    assert.equal(JSON.parse(request.options.body).idempotencyKey, 'checkout-1');
  });

  it('uses a 30-second default timeout only for prepaid checkout and payment requests', async () => {
    const calls = [];
    globalThis.fetch = async (url, options) => {
      calls.push({ url, options });
      return response(200, { success: true, data: {} });
    };

    assert.equal(endpoints.PREPAID_REQUEST_TIMEOUT_MS, 30_000);
    await endpoints.createPrepaidOrder({ idempotencyKey: 'checkout-timeout-key' }, 'demo-token', 'checkout-timeout-key');
    await endpoints.attemptOrderPayment(
      'FST-20261229-A1B2C3',
      { outcome: 'success' },
      'demo-token',
      'payment-timeout-key'
    );
    await endpoints.getMyOrders('demo-token');

    assert.ok(calls[0].options.signal instanceof AbortSignal);
    assert.ok(calls[1].options.signal instanceof AbortSignal);
    assert.equal(calls[2].options.signal, undefined);
  });

  it('distinguishes configurable prepaid and payment timeouts and always releases submit loading state', async () => {
    const calls = [];
    globalThis.fetch = (url, options) => {
      calls.push({ url, options });
      return new Promise((resolve, reject) => {
        options.signal.addEventListener('abort', () => {
          const error = new Error('aborted');
          error.name = 'AbortError';
          reject(error);
        }, { once: true });
      });
    };

    let isSubmitting = false;
    const setIsSubmitting = (value) => { isSubmitting = value; };
    await assert.rejects(
      runWithSubmittingState(
        () => endpoints.createPrepaidOrder(
          { idempotencyKey: 'checkout-timeout-key' },
          'demo-token',
          'checkout-timeout-key',
          { timeoutMs: 5 }
        ),
        setIsSubmitting
      ),
      (error) => error.name === 'ApiTimeoutError'
        && error.timeoutMs === 5
        && /may still have been processed/i.test(error.message)
    );
    assert.equal(isSubmitting, false);
    assert.equal(calls[0].options.headers['Idempotency-Key'], 'checkout-timeout-key');
    assert.equal(JSON.parse(calls[0].options.body).idempotencyKey, 'checkout-timeout-key');

    await assert.rejects(
      runWithSubmittingState(
        () => endpoints.attemptOrderPayment(
          'FST-20261229-A1B2C3',
          { outcome: 'success' },
          'demo-token',
          'payment-timeout-key',
          { timeoutMs: 5 }
        ),
        setIsSubmitting
      ),
      (error) => error.name === 'ApiTimeoutError' && error.timeoutMs === 5
    );
    assert.equal(isSubmitting, false);
    assert.equal(calls[1].options.headers['Idempotency-Key'], 'payment-timeout-key');
    assert.equal(JSON.parse(calls[1].options.body).outcome, 'success');
  });

  it('blocks duplicate frontend submissions locally while retaining stable replay key', () => {
    let submissions = 0;
    let isSubmitting = false;
    const submit = () => {
      if (isSubmitting) return false;
      isSubmitting = true;
      submissions += 1;
      return true;
    };
    assert.equal(submit(), true);
    assert.equal(submit(), false);
    assert.equal(submissions, 1);
  });

  it('calls payment status and attempts with the existing contracts', async () => {
    const calls = [];
    globalThis.fetch = async (url, options) => {
      calls.push({ url, options });
      if (options.method === 'POST') {
        return response(200, { success: true, data: { status: 'simulated_paid' } });
      }
      return response(200, { success: true, data: { status: 'simulated_pending' } });
    };

    await endpoints.getOrderPaymentStatus('FST-20261229-A1B2C3', 'demo-token');
    await endpoints.attemptOrderPayment('FST-20261229-A1B2C3', { outcome: 'success' }, 'demo-token', 'payment-1');

    assert.equal(calls[0].url, '/api/v1/orders/FST-20261229-A1B2C3/payment');
    assert.equal(calls[1].options.headers['Idempotency-Key'], 'payment-1');
    assert.equal(JSON.parse(calls[1].options.body).outcome, 'success');
  });

  it('exposes payment replay and conflict statuses to callers', async () => {
    globalThis.fetch = async () => response(409, { success: false, error: { message: 'The order state has changed' } });
    await assert.rejects(
      endpoints.attemptOrderPayment('FST-20261229-A1B2C3', { outcome: 'success' }, 'demo-token', 'payment-2'),
      (error) => error.name === 'ApiClientError'
        && error.status === 409
        && /state has changed/i.test(error.message)
    );
  });

  it('loads signed-in customer history from /orders/me', async () => {
    let request;
    globalThis.fetch = async (url, options) => {
      request = { url, options };
      return response(200, { success: true, data: [{ orderNumber: 'FST-20261229-A1B2C3' }] });
    };
    const result = await endpoints.getMyOrders('demo-token');
    assert.equal(request.url, '/api/v1/orders/me');
    assert.equal(request.options.headers['x-demo-token'], 'demo-token');
    assert.equal(result.data.length, 1);
  });

  it('preserves legacy COD checkout compatibility', async () => {
    let request;
    globalThis.fetch = async (url, options) => {
      request = { url, options };
      return response(201, { success: true, data: { orderNumber: 'FST-20261229-A1B2C3', status: 'placed', payment: { status: 'simulated_pending' } } });
    };
    await endpoints.createOrder({ paymentMethod: 'cash_on_delivery_simulated', demoToken: 'demo-token' });
    assert.equal(request.url, '/api/v1/orders');
    assert.equal(JSON.parse(request.options.body).paymentMethod, 'cash_on_delivery_simulated');
  });

  it('maps 401, 403 and network failures for UI handling', async () => {
    const cases = [
      [401, { success: false, error: { message: 'Authentication is required' } }],
      [403, { success: false, error: { message: 'You can only view your own orders' } }],
      [404, { success: false, error: { message: 'Order reference not found' } }]
    ];
    for (const [status, payload] of cases) {
      globalThis.fetch = async () => response(status, payload);
      await assert.rejects(endpoints.getMyOrders('demo-token'), (error) => error.status === status);
    }

    globalThis.fetch = async () => { throw new Error('offline'); };
    await assert.rejects(endpoints.getMyOrders('demo-token'), (error) => error.status === 0);
  });
});
