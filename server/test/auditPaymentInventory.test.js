import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { createApp } from '../src/app.js';
import { memoryStore } from '../src/repositories/memoryStore.js';

let server;
let baseUrl;

async function request(path, { method = 'GET', body, token } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers['x-demo-token'] = token;
  const response = await fetch(`${baseUrl}/api/v1${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  return { status: response.status, payload: await response.json() };
}

async function login(email) {
  const result = await request('/auth/demo-login', {
    method: 'POST',
    body: { email }
  });
  assert.equal(result.status, 200);
  return result.payload.data.demoToken;
}

before(async () => {
  server = createApp().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));
beforeEach(() => memoryStore.reset());

describe('payment simulation and reservation audit coverage', () => {
  it('records cash-on-delivery as simulated pending and reserves stock without charging', async () => {
    const customer = await login('customer.demo@fasty.example');
    const product = memoryStore.products.find((item) => item.id === 'prd-plantain');
    const initialStock = product.stock;

    const result = await request('/orders', {
      method: 'POST',
      token: customer,
      body: {
        customerName: 'Audit Customer',
        customerPhone: '000-000-0000',
        fulfilmentMethod: 'delivery',
        deliveryArea: 'Adum, Kumasi',
        deliveryAddress: 'Audit Street',
        paymentMethod: 'cash_on_delivery_simulated',
        items: [{ productId: 'prd-plantain', quantity: 2 }],
        demoToken: customer
      }
    });

    assert.equal(result.status, 201);
    assert.equal(result.payload.data.payment.status, 'simulated_pending');
    assert.equal(result.payload.data.payment.simulated, true);
    assert.match(result.payload.data.payment.reference, /^SIM-/);
    const reservedProduct = memoryStore.products.find((item) => item.id === 'prd-plantain');
    assert.equal(reservedProduct.stock, initialStock);
    assert.equal(reservedProduct.reserved, 2);
    assert.ok(result.payload.data.inventoryReservedAt);
  });

  it('releases a reservation exactly once on supported direct cancellation', async () => {
    const customer = await login('customer.demo@fasty.example');
    const admin = await login('admin.demo@fasty.example');
    const currentReserved = () => (
      memoryStore.products.find((item) => item.id === 'prd-plantain').reserved
    );
    const created = await request('/orders', {
      method: 'POST',
      token: customer,
      body: {
        customerName: 'Audit Customer',
        customerPhone: '000-000-0000',
        fulfilmentMethod: 'delivery',
        deliveryArea: 'Adum, Kumasi',
        deliveryAddress: 'Audit Street',
        paymentMethod: 'momo_mtn_simulated',
        items: [{ productId: 'prd-plantain', quantity: 1 }],
        demoToken: customer
      }
    });
    const orderNumber = created.payload.data.orderNumber;
    assert.equal(currentReserved(), 1);

    const body = { reason: 'changed_mind', note: 'Audit cancellation' };
    const cancelled = await request(`/orders/${orderNumber}/cancel`, {
      method: 'POST',
      token: customer,
      body
    });
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.payload.data.status, 'cancellation_requested');
    assert.equal(currentReserved(), 1);
    const approved = await request(`/admin/orders/${orderNumber}/cancellation`, {
      method: 'POST',
      token: admin,
      body: { decision: 'approve' }
    });
    assert.equal(approved.status, 200);
    assert.equal(approved.payload.data.status, 'cancelled');
    assert.equal(currentReserved(), 0);

    const duplicate = await request(`/orders/${orderNumber}/cancel`, {
      method: 'POST',
      token: customer,
      body
    });
    assert.equal(duplicate.status, 400);
    assert.equal(currentReserved(), 0);
  });
});
