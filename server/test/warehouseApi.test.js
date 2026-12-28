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
  return result.payload.data.demoToken;
}

async function createPickup(token) {
  const result = await request('/orders', {
    method: 'POST',
    token,
    body: {
      customerName: 'Warehouse Test Customer',
      customerPhone: '000-000-0000',
      fulfilmentMethod: 'pickup',
      paymentMethod: 'momo_mtn_simulated',
      items: [{ productId: 'prd-plantain', quantity: 1 }],
      demoToken: token
    }
  });
  assert.equal(result.status, 201);
  return result.payload.data.orderNumber;
}

before(async () => {
  server = createApp().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));
beforeEach(() => memoryStore.reset());

describe('warehouse operations API', () => {
  it('allows warehouse staff and admins, but rejects customers', async () => {
    const warehouse = await login('warehouse.demo@fasty.example');
    const customer = await login('customer.demo@fasty.example');
    assert.equal((await request('/warehouse/overview', { token: warehouse })).status, 200);
    assert.equal((await request('/warehouse/overview', { token: customer })).status, 403);
    assert.equal((await request('/warehouse/overview')).status, 401);
  });

  it('prevents duplicate claims and validates picking quantities', async () => {
    const warehouse = await login('warehouse.demo@fasty.example');
    const secondWarehouse = await login('warehouse.demo@fasty.example');
    const orderNumber = await createPickup(warehouse);
    assert.equal((await request(`/warehouse/orders/${orderNumber}/claim`, { method: 'POST', token: warehouse })).status, 200);
    assert.equal((await request(`/warehouse/orders/${orderNumber}/claim`, { method: 'POST', token: secondWarehouse })).status, 409);
    assert.equal((await request(`/warehouse/orders/${orderNumber}/pick/prd-plantain`, {
      method: 'POST',
      token: warehouse,
      body: { quantity: 99 }
    })).status, 400);
  });

  it('looks up barcodes and enforces scanned product matching, duplicate handling and access control', async () => {
    const warehouse = await login('warehouse.demo@fasty.example');
    const customer = await login('customer.demo@fasty.example');
    const plantain = (await request('/catalog/prd-plantain')).payload.data;
    const tomatoes = (await request('/catalog/prd-tomatoes')).payload.data;
    assert.equal((await request(`/warehouse/barcodes/${plantain.barcode}`, { token: customer })).status, 403);
    assert.equal((await request('/warehouse/scan', { method: 'POST', token: warehouse, body: { barcode: '123' } })).status, 400);
    assert.equal((await request('/warehouse/scan', { method: 'POST', token: warehouse, body: { barcode: '999999999999' } })).status, 404);

    const orderNumber = await createPickup(warehouse);
    await request(`/warehouse/orders/${orderNumber}/claim`, { method: 'POST', token: warehouse });
    const scan = await request('/warehouse/scan', {
      method: 'POST',
      token: warehouse,
      body: { barcode: plantain.barcode, orderNumber }
    });
    assert.equal(scan.status, 200);
    assert.equal(scan.payload.data.matchesExpectedItem, true);
    const incorrect = await request(`/warehouse/orders/${orderNumber}/pick/prd-plantain`, {
      method: 'POST',
      token: warehouse,
      body: { barcode: tomatoes.barcode, quantity: 1 }
    });
    assert.equal(incorrect.status, 400);
    const picked = await request(`/warehouse/orders/${orderNumber}/pick/prd-plantain`, {
      method: 'POST',
      token: warehouse,
      body: { barcode: plantain.barcode, quantity: 1 }
    });
    assert.equal(picked.status, 200);
    const duplicate = await request(`/warehouse/orders/${orderNumber}/pick/prd-plantain`, {
      method: 'POST',
      token: warehouse,
      body: { barcode: plantain.barcode, quantity: 1 }
    });
    assert.equal(duplicate.status, 400);
  });

  it('completes picking, bag validation, packing and pickup verification', async () => {
    const token = await login('warehouse.demo@fasty.example');
    const customer = await login('customer.demo@fasty.example');
    const orderNumber = await createPickup(customer);
    const post = (path, body) => request(path, { method: 'POST', token, body });
    await post(`/warehouse/orders/${orderNumber}/claim`);
    await post(`/warehouse/orders/${orderNumber}/pick/prd-plantain`, { quantity: 1 });
    await post(`/warehouse/orders/${orderNumber}/finish-picking`);
    await post(`/warehouse/orders/${orderNumber}/start-packing`);
    const bag = (await post(`/warehouse/orders/${orderNumber}/bags`)).payload.data.warehouse.bags[0].bagId;
    assert.equal((await post(`/warehouse/orders/${orderNumber}/bags/${bag}/pack`)).status, 400);
    await post(`/warehouse/orders/${orderNumber}/bags/${bag}/items`, { productId: 'prd-plantain', quantity: 1 });
    await post(`/warehouse/orders/${orderNumber}/bags/${bag}/pack`);
    await post(`/warehouse/orders/${orderNumber}/ready`);
    const tracking = await request(`/orders/${orderNumber}`, { token: customer });
    const pickupPin = tracking.payload.data.warehouse.pickupPin;
    assert.match(pickupPin, /^\d{6}$/);
    const pickup = await post(`/warehouse/orders/${orderNumber}/pickup`, { verification: pickupPin });
    assert.equal(pickup.status, 200);
    assert.equal(pickup.payload.data.warehouse.stage, 'collected');
    assert.equal(pickup.payload.data.status, 'delivered');
    const activity = await request(`/warehouse/activity?orderNumber=${orderNumber}`, { token });
    assert.ok(activity.payload.data.some((event) => event.type === 'pickup_completed'));
  });
});
