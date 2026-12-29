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
    method, headers, body: body === undefined ? undefined : JSON.stringify(body)
  });
  return { status: response.status, payload: await response.json() };
}
async function login(email) {
  return (await request('/auth/demo-login', {
    method: 'POST', body: { email }
  })).payload.data.demoToken;
}
async function readyOrder(customerToken, warehouseToken) {
  const created = await request('/orders', {
    method: 'POST', token: customerToken,
    body: {
      customerName: 'QR Test Customer', customerPhone: '000-000-0000',
      fulfilmentMethod: 'delivery', deliveryArea: 'Adum, Kumasi',
      deliveryAddress: 'QR Test Street', paymentMethod: 'momo_mtn_simulated',
      items: [{ productId: 'prd-plantain', quantity: 1 }]
    }
  });
  const orderNumber = created.payload.data.orderNumber;
  const post = (path, body) => request(path, { method: 'POST', token: warehouseToken, body });
  await post(`/warehouse/orders/${orderNumber}/claim`);
  await post(`/warehouse/orders/${orderNumber}/pick/prd-plantain`, { quantity: 1 });
  await post(`/warehouse/orders/${orderNumber}/finish-picking`);
  await post(`/warehouse/orders/${orderNumber}/start-packing`);
  const bag = (await post(`/warehouse/orders/${orderNumber}/bags`)).payload.data.warehouse.bags[0].bagId;
  await post(`/warehouse/orders/${orderNumber}/bags/${bag}/items`, { productId: 'prd-plantain', quantity: 1 });
  await post(`/warehouse/orders/${orderNumber}/bags/${bag}/pack`);
  const ready = await post(`/warehouse/orders/${orderNumber}/ready`);
  return { orderNumber, reference: ready.payload.data.warehouse.qrReference, bag };
}

before(async () => {
  server = createApp().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise((resolve) => server.close(resolve)));
beforeEach(() => memoryStore.reset());

describe('delivery-bag QR verification', () => {
  it('creates distinct references for each bag and verifies them independently', async () => {
    const customer = await login('customer.demo@fasty.example');
    const warehouse = await login('warehouse.demo@fasty.example');
    const created = await request('/orders', {
      method: 'POST', token: customer,
      body: {
        customerName: 'Multi Bag Customer', customerPhone: '000-000-0000',
        fulfilmentMethod: 'delivery', deliveryArea: 'Adum, Kumasi',
        deliveryAddress: 'Multi Bag Street', paymentMethod: 'momo_mtn_simulated',
        items: [{ productId: 'prd-plantain', quantity: 2 }]
      }
    });
    const orderNumber = created.payload.data.orderNumber;
    const post = (path, body) => request(path, { method: 'POST', token: warehouse, body });
    await post(`/warehouse/orders/${orderNumber}/claim`);
    await post(`/warehouse/orders/${orderNumber}/pick/prd-plantain`, { quantity: 2 });
    await post(`/warehouse/orders/${orderNumber}/finish-picking`);
    await post(`/warehouse/orders/${orderNumber}/start-packing`);
    const first = (await post(`/warehouse/orders/${orderNumber}/bags`)).payload.data.warehouse.bags[0];
    const second = (await post(`/warehouse/orders/${orderNumber}/bags`)).payload.data.warehouse.bags[1];
    await post(`/warehouse/orders/${orderNumber}/bags/${first.bagId}/items`, { productId: 'prd-plantain', quantity: 1 });
    await post(`/warehouse/orders/${orderNumber}/bags/${second.bagId}/items`, { productId: 'prd-plantain', quantity: 1 });
    await post(`/warehouse/orders/${orderNumber}/bags/${first.bagId}/pack`);
    await post(`/warehouse/orders/${orderNumber}/bags/${second.bagId}/pack`);
    const ready = await post(`/warehouse/orders/${orderNumber}/ready`);
    const bags = ready.payload.data.warehouse.bags;
    assert.equal(bags[0].totalBags, 2);
    assert.equal(bags[1].totalBags, 2);
    assert.notEqual(bags[0].qrReference, bags[1].qrReference);
    assert.match(bags[0].qrReference, /^[A-Za-z0-9_-]{43}$/);
    assert.equal((await request('/warehouse/qr/verify', {
      method: 'POST', token: warehouse,
      body: { reference: bags[0].qrReference, orderNumber }
    })).status, 200);
    assert.equal((await request('/warehouse/qr/verify', {
      method: 'POST', token: warehouse,
      body: { reference: bags[0].qrReference, orderNumber }
    })).status, 409);
    assert.equal((await request('/warehouse/qr/verify', {
      method: 'POST', token: warehouse,
      body: { reference: bags[1].qrReference, orderNumber }
    })).status, 200);
  });

  it('generates unique secure references and verifies only the expected order once', async () => {
    const customer = await login('customer.demo@fasty.example');
    const warehouse = await login('warehouse.demo@fasty.example');
    const first = await readyOrder(customer, warehouse);
    const second = await readyOrder(customer, warehouse);
    assert.match(first.reference, /^[A-Za-z0-9_-]{43}$/);
    assert.notEqual(first.reference, second.reference);

    const valid = await request('/warehouse/qr/verify', {
      method: 'POST', token: warehouse,
      body: { reference: `FASTY-BAG:${first.reference}`, orderNumber: first.orderNumber }
    });
    assert.equal(valid.status, 200);
    const duplicate = await request('/warehouse/qr/verify', {
      method: 'POST', token: warehouse,
      body: { reference: first.reference, orderNumber: first.orderNumber }
    });
    assert.equal(duplicate.status, 409);
    assert.equal((await request('/warehouse/qr/verify', {
      method: 'POST', token: warehouse,
      body: { reference: 'not-a-real-reference', orderNumber: first.orderNumber }
    })).status, 404);
    assert.equal((await request('/warehouse/qr/verify', {
      method: 'POST', token: warehouse,
      body: { reference: first.reference, orderNumber: second.orderNumber }
    })).status, 400);
    assert.equal((await request('/warehouse/qr/verify', {
      method: 'POST', body: { reference: second.reference, orderNumber: second.orderNumber }
    })).status, 401);
  });

  it('restricts rider verification to the assigned order and does not deliver it', async () => {
    const customer = await login('customer.demo@fasty.example');
    const warehouse = await login('warehouse.demo@fasty.example');
    const admin = await login('admin.demo@fasty.example');
    const rider = await login('rider.demo@fasty.example');
    const first = await readyOrder(customer, warehouse);
    const second = await readyOrder(customer, warehouse);
    await request(`/warehouse/orders/${first.orderNumber}/handover`, { method: 'POST', token: warehouse });
    await request(`/warehouse/orders/${second.orderNumber}/handover`, { method: 'POST', token: warehouse });
    await request(`/admin/deliveries/${first.orderNumber}/assign`, {
      method: 'POST', token: admin, body: { riderId: 'usr-rider' }
    });
    await request(`/admin/deliveries/${second.orderNumber}/assign`, {
      method: 'POST', token: admin, body: { riderId: 'usr-rider' }
    });
    assert.equal((await request(`/rider/deliveries/${second.orderNumber}/verify-qr`, {
      method: 'POST', token: rider, body: { reference: first.reference }
    })).status, 400);
    const verified = await request(`/rider/deliveries/${first.orderNumber}/verify-qr`, {
      method: 'POST', token: rider, body: { reference: first.reference }
    });
    assert.equal(verified.status, 200);
    assert.equal(verified.payload.data.status, 'packing');
    assert.equal((await request(`/rider/deliveries/${first.orderNumber}/verify-qr`, {
      method: 'POST', token: rider, body: { reference: first.reference }
    })).status, 409);
  });

  it('persists warehouse verification on the scanned bag after order reload', async () => {
    const customer = await login('customer.demo@fasty.example');
    const warehouse = await login('warehouse.demo@fasty.example');
    const prepared = await readyOrder(customer, warehouse);
    const before = (await request(`/warehouse/orders/${prepared.orderNumber}`, { token: warehouse })).payload.data;
    const bag = before.warehouse.bags[0];

    assert.equal(bag.warehouseQrVerifiedAt, null);
    assert.equal((await request('/warehouse/qr/verify', {
      method: 'POST', token: warehouse,
      body: { reference: bag.qrReference, orderNumber: prepared.orderNumber }
    })).status, 200);

    const after = (await request(`/warehouse/orders/${prepared.orderNumber}`, { token: warehouse })).payload.data;
    assert.ok(after.warehouse.bags[0].warehouseQrVerifiedAt);
    assert.equal(after.warehouse.qrVerifiedAt, null);
  });

  it('rejects a wrong-order or duplicate individual bag QR scan', async () => {
    const customer = await login('customer.demo@fasty.example');
    const warehouse = await login('warehouse.demo@fasty.example');
    const first = await readyOrder(customer, warehouse);
    const second = await readyOrder(customer, warehouse);

    assert.equal((await request('/warehouse/qr/verify', {
      method: 'POST', token: warehouse,
      body: { reference: first.reference, orderNumber: second.orderNumber }
    })).status, 400);
    assert.equal((await request('/warehouse/qr/verify', {
      method: 'POST', token: warehouse,
      body: { reference: first.reference, orderNumber: first.orderNumber }
    })).status, 200);
    assert.equal((await request('/warehouse/qr/verify', {
      method: 'POST', token: warehouse,
      body: { reference: first.reference, orderNumber: first.orderNumber }
    })).status, 409);
  });
});
