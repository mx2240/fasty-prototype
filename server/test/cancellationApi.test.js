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
  const response = await request('/auth/demo-login', { method: 'POST', body: { email } });
  return response.payload.data.demoToken;
}
async function createDelivery(token) {
  const result = await request('/orders', {
    method: 'POST',
    token,
    body: {
      customerName: 'Cancellation Customer',
      customerPhone: '000-000-0000',
      fulfilmentMethod: 'delivery',
      deliveryArea: 'Adum, Kumasi',
      deliveryAddress: 'Cancellation Test Street',
      paymentMethod: 'momo_mtn_simulated',
      items: [{ productId: 'prd-plantain', quantity: 1 }],
      demoToken: token
    }
  });
  assert.equal(result.status, 201);
  return result.payload.data;
}
async function prepare(orderNumber, warehouseToken) {
  const post = (path, body) => request(path, { method: 'POST', token: warehouseToken, body });
  assert.equal((await post(`/warehouse/orders/${orderNumber}/claim`)).status, 200);
  assert.equal((await post(`/warehouse/orders/${orderNumber}/pick/prd-plantain`, { quantity: 1 })).status, 200);
  assert.equal((await post(`/warehouse/orders/${orderNumber}/finish-picking`)).status, 200);
  assert.equal((await post(`/warehouse/orders/${orderNumber}/start-packing`)).status, 200);
  const bag = (await post(`/warehouse/orders/${orderNumber}/bags`)).payload.data.warehouse.bags[0].bagId;
  assert.equal((await post(`/warehouse/orders/${orderNumber}/bags/${bag}/items`, { productId: 'prd-plantain', quantity: 1 })).status, 200);
  assert.equal((await post(`/warehouse/orders/${orderNumber}/bags/${bag}/pack`)).status, 200);
  assert.equal((await post(`/warehouse/orders/${orderNumber}/ready`)).status, 200);
}

before(async () => {
  server = createApp().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise((resolve) => server.close(resolve)));
beforeEach(() => memoryStore.reset());

describe('customer cancellation API', () => {
  it('creates a snapshot for an owned unprocessed order and only releases after approval', async () => {
    const customer = await login('customer.demo@fasty.example');
    const admin = await login('admin.demo@fasty.example');
    const otherCustomer = await login('warehouse.demo@fasty.example');
    const order = await createDelivery(customer);
    const productBefore = memoryStore.products.find((product) => product.id === 'prd-plantain');
    assert.equal(productBefore.reserved, 1);

    const unauthorized = await request(`/orders/${order.orderNumber}/cancel`, {
      method: 'POST',
      token: otherCustomer,
      body: { reason: 'changed_mind' }
    });
    assert.equal(unauthorized.status, 403);

    const cancelled = await request(`/orders/${order.orderNumber}/cancel`, {
      method: 'POST',
      token: customer,
      body: { reason: 'changed_mind' }
    });
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.payload.data.status, 'cancellation_requested');
    assert.equal(cancelled.payload.data.cancellation.status, 'pending');
    assert.equal(cancelled.payload.data.cancellation.previousLifecycleState, 'placed');
    assert.equal(cancelled.payload.data.cancellation.previousWarehouseStage, 'new');
    assert.equal(cancelled.payload.data.cancellation.requestVersion, cancelled.payload.data.stateVersion);
    assert.equal(memoryStore.products.find((product) => product.id === 'prd-plantain').reserved, 1);

    const duplicate = await request(`/orders/${order.orderNumber}/cancel`, {
      method: 'POST',
      token: customer,
      body: { reason: 'other', note: 'Again' }
    });
    assert.equal(duplicate.status, 409);
    const approved = await request(`/admin/orders/${order.orderNumber}/cancellation`, {
      method: 'POST',
      token: admin,
      body: { decision: 'approve' }
    });
    assert.equal(approved.status, 200);
    assert.equal(approved.payload.data.status, 'cancelled');
    assert.equal(memoryStore.products.find((product) => product.id === 'prd-plantain').reserved, 0);
  });

  it('creates a pending request, then supports admin approval and inventory-safe finalization', async () => {
    const customer = await login('customer.demo@fasty.example');
    const warehouse = await login('warehouse.demo@fasty.example');
    const admin = await login('admin.demo@fasty.example');
    const order = await createDelivery(customer);
    await prepare(order.orderNumber, warehouse);

    const requestCancellation = await request(`/orders/${order.orderNumber}/cancel`, {
      method: 'POST',
      token: customer,
      body: { reason: 'incorrect_address', note: 'The address changed after I placed the order.' }
    });
    assert.equal(requestCancellation.status, 200);
    assert.equal(requestCancellation.payload.data.status, 'cancellation_requested');
    assert.equal(requestCancellation.payload.data.cancellation.status, 'pending');

    const requests = await request('/admin/cancellations', { token: admin });
    assert.equal(requests.status, 200);
    assert.equal(requests.payload.data[0].cancellation.note, 'The address changed after I placed the order.');

    const approved = await request(`/admin/orders/${order.orderNumber}/cancellation`, {
      method: 'POST',
      token: admin,
      body: { decision: 'approve', note: 'Approved by operations.' }
    });
    assert.equal(approved.status, 200);
    assert.equal(approved.payload.data.status, 'cancelled');
    assert.equal(memoryStore.products.find((product) => product.id === 'prd-plantain').reserved, 0);

    const warehouseAttempt = await request(`/warehouse/orders/${order.orderNumber}/claim`, {
      method: 'POST',
      token: warehouse
    });
    assert.equal(warehouseAttempt.status, 400);
  });

  it('rejects a pending request without changing the workflow and blocks delivery cancellation', async () => {
    const customer = await login('customer.demo@fasty.example');
    const warehouse = await login('warehouse.demo@fasty.example');
    const admin = await login('admin.demo@fasty.example');
    const rider = await login('rider.demo@fasty.example');
    const order = await createDelivery(customer);
    await prepare(order.orderNumber, warehouse);
    const pending = await request(`/orders/${order.orderNumber}/cancel`, {
      method: 'POST',
      token: customer,
      body: { reason: 'wrong_products' }
    });
    assert.equal(pending.status, 200);

    const rejected = await request(`/admin/orders/${order.orderNumber}/cancellation`, {
      method: 'POST',
      token: admin,
      body: { decision: 'reject', note: 'The order is already fully prepared.' }
    });
    assert.equal(rejected.status, 200);
    assert.equal(rejected.payload.data.status, 'packing');
    assert.equal(rejected.payload.data.cancellation.status, 'rejected');
    assert.equal(memoryStore.products.find((product) => product.id === 'prd-plantain').reserved, 1);

    const record = memoryStore.orders.find((item) => item.orderNumber === order.orderNumber);
    record.status = 'out_for_delivery';
    record.rider = { riderId: 'usr-rider', status: 'collected' };
    const blocked = await request(`/orders/${order.orderNumber}/cancel`, {
      method: 'POST',
      token: customer,
      body: { reason: 'delivery_too_long' }
    });
    assert.equal(blocked.status, 400);
    assert.equal((await request(`/rider/deliveries/${order.orderNumber}/collect`, {
      method: 'POST',
      token: rider,
      body: { bagIds: [] }
    })).status, 400);
  });

  it('does not allow cancellation of delivered orders', async () => {
    const customer = await login('customer.demo@fasty.example');
    const order = await createDelivery(customer);
    const record = memoryStore.orders.find((item) => item.orderNumber === order.orderNumber);
    record.status = 'delivered';
    const response = await request(`/orders/${order.orderNumber}/cancel`, {
      method: 'POST',
      token: customer,
      body: { reason: 'changed_mind' }
    });
    assert.equal(response.status, 400);
  });

  it('rejects a stale cancellation decision without restoring over newer activity', async () => {
    const customer = await login('customer.demo@fasty.example');
    const admin = await login('admin.demo@fasty.example');
    const order = await createDelivery(customer);
    const pending = await request(`/orders/${order.orderNumber}/cancel`, {
      method: 'POST',
      token: customer,
      body: { reason: 'changed_mind' }
    });
    const record = memoryStore.orders.find((item) => item.orderNumber === order.orderNumber);
    record.warehouse = { ...(record.warehouse || {}), stage: 'picking' };
    record.stateVersion += 1;
    const rejected = await request(`/admin/orders/${order.orderNumber}/cancellation`, {
      method: 'POST',
      token: admin,
      body: { decision: 'reject' }
    });
    assert.equal(rejected.status, 409);
    assert.equal(record.status, 'cancellation_requested');
    assert.equal(record.warehouse.stage, 'picking');
    assert.equal(record.cancellation.requestVersion, pending.payload.data.cancellation.requestVersion);
  });
});
