import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { createApp } from '../src/app.js';
import { memoryStore } from '../src/repositories/memoryStore.js';

let server;
let baseUrl;
const request = async (path, { method = 'GET', body, token, idempotencyKey } = {}) => {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers['x-auth-token'] = token;
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  const response = await fetch(`${baseUrl}/api/v1${path}`, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body)
  });
  return { status: response.status, payload: await response.json() };
};

before(async () => {
  server = createApp().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise((resolve) => server.close(resolve)));
beforeEach(() => memoryStore.reset());

describe('customer authentication and simulated payment', () => {
  it('registers, logs in with a hash, rejects invalid credentials and protects routes', async () => {
    const registered = await request('/auth/register', {
      method: 'POST',
      body: { name: 'Test Customer', email: 'test@example.com', password: 'correct horse battery' }
    });
    assert.equal(registered.status, 201);
    assert.ok(registered.payload.data.token);
    assert.equal(registered.payload.data.user.passwordHash, undefined);
    assert.match(memoryStore.users.find((u) => u.email === 'test@example.com').passwordHash, /^scrypt\$/);
    assert.equal((await request('/auth/me')).status, 401);
    assert.equal((await request('/auth/login', {
      method: 'POST', body: { email: 'test@example.com', password: 'wrong password' }
    })).status, 401);
  });

  it('supports payment failure/success transitions and idempotent retries', async () => {
    const auth = await request('/auth/register', {
      method: 'POST',
      body: { name: 'Pay Customer', email: 'pay@example.com', password: 'correct horse battery' }
    });
    const token = auth.payload.data.token;
    const orderResult = await request('/orders', {
      method: 'POST', token,
      body: {
        customerName: 'ignored', customerPhone: '000-000-0000', fulfilmentMethod: 'pickup',
        paymentMethod: 'cash_on_delivery_simulated', items: [{ productId: 'prd-plantain', quantity: 1 }]
      }
    });
    assert.equal(orderResult.status, 201);
    const orderNumber = orderResult.payload.data.orderNumber;
    const first = await request(`/orders/${orderNumber}/payment`, {
      method: 'POST', token, idempotencyKey: 'failure-key-1', body: { outcome: 'failure' }
    });
    assert.equal(first.payload.data.status, 'simulated_failed');
    assert.equal(memoryStore.products.find((p) => p.id === 'prd-plantain').reserved, 0);
    assert.equal((await request(`/orders/${orderNumber}/payment`, {
      method: 'POST', token, idempotencyKey: 'failure-key-2', body: { outcome: 'success' }
    })).status, 409);
  });

  it('keeps concurrent payment requests from overselling or double-releasing stock', async () => {
    const auth = await request('/auth/register', {
      method: 'POST',
      body: { name: 'Concurrent Customer', email: 'concurrent@example.com', password: 'correct horse battery' }
    });
    const token = auth.payload.data.token;
    const created = await request('/orders', {
      method: 'POST', token,
      body: {
        customerName: 'ignored', customerPhone: '000-000-0000', fulfilmentMethod: 'pickup',
        paymentMethod: 'cash_on_delivery_simulated', items: [{ productId: 'prd-tomatoes', quantity: 2 }]
      }
    });
    const orderNumber = created.payload.data.orderNumber;
    const results = await Promise.all([
      request(`/orders/${orderNumber}/payment`, { method: 'POST', token, idempotencyKey: 'concurrent-key', body: { outcome: 'success' } }),
      request(`/orders/${orderNumber}/payment`, { method: 'POST', token, idempotencyKey: 'concurrent-key', body: { outcome: 'success' } })
    ]);
    assert.deepEqual(results.map((result) => result.status).sort(), [200, 200]);
    assert.equal(memoryStore.products.find((p) => p.id === 'prd-tomatoes').reserved, 2);
  });
});
