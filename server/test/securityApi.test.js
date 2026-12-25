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
  assert.equal(response.status, 200);
  return response.payload.data.demoToken;
}

before(async () => {
  server = createApp().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));
beforeEach(() => memoryStore.reset());

describe('staging security protections', () => {
  it('requires a session for customer-owned order lookup and enforces ownership', async () => {
    memoryStore.users.push({
      id: 'usr-customer-b',
      name: 'Abena Owusu (Demo Customer B)',
      email: 'customer-b.demo@fasty.example',
      role: 'customer',
      area: 'Ahodwo, Kumasi',
      phone: '000-000-0000',
      isSample: true,
      isActive: true
    });
    const customerA = await login('customer.demo@fasty.example');
    const customerB = await login('customer-b.demo@fasty.example');
    const created = await request('/orders', {
      method: 'POST',
      token: customerA,
      body: {
        customerName: 'Kwame Mensah',
        customerPhone: '000-000-0000',
        fulfilmentMethod: 'delivery',
        deliveryArea: 'Adum, Kumasi',
        deliveryAddress: 'Fictional Demo Street',
        paymentMethod: 'momo_mtn_simulated',
        items: [{ productId: 'prd-plantain', quantity: 1 }],
        demoToken: customerA
      }
    });
    assert.equal(created.status, 201);
    const orderNumber = created.payload.data.orderNumber;

    assert.equal((await request(`/orders/${orderNumber}`)).status, 401);
    assert.equal((await request(`/orders/${orderNumber}`, { token: customerB })).status, 403);
    assert.equal((await request(`/orders/${orderNumber}`, { token: customerA })).status, 200);
  });

  it('exposes the PIN only to the owning customer in tracking responses', async () => {
    memoryStore.users.push({
      id: 'usr-customer-b',
      name: 'Abena Owusu (Demo Customer B)',
      email: 'customer-b.demo@fasty.example',
      role: 'customer',
      area: 'Ahodwo, Kumasi',
      phone: '000-000-0000',
      isSample: true,
      isActive: true
    });
    const customer = await login('customer.demo@fasty.example');
    const otherCustomer = await login('customer-b.demo@fasty.example');
    const admin = await login('admin.demo@fasty.example');
    const order = await request('/orders', {
      method: 'POST',
      token: customer,
      body: {
        customerName: 'Kwame Mensah',
        customerPhone: '000-000-0000',
        fulfilmentMethod: 'delivery',
        deliveryArea: 'Adum, Kumasi',
        deliveryAddress: 'Fictional Demo Street',
        paymentMethod: 'momo_mtn_simulated',
        items: [{ productId: 'prd-plantain', quantity: 1 }],
        demoToken: customer
      }
    });
    const record = memoryStore.orders.find((item) => item.orderNumber === order.payload.data.orderNumber);
    record.rider = { riderId: 'usr-rider', deliveryPin: '123456', status: 'assigned' };
    const publicResponse = await request(`/orders/${record.orderNumber}`);
    assert.equal(publicResponse.status, 401);
    const response = await request(`/orders/${record.orderNumber}`, { token: customer });
    assert.equal(response.status, 200);
    assert.equal(response.payload.data.rider.deliveryPin, '123456');
    const otherResponse = await request(`/orders/${record.orderNumber}`, { token: otherCustomer });
    assert.equal(otherResponse.status, 403);

    const adminResponse = await request('/admin/deliveries', { token: admin });
    assert.equal(adminResponse.status, 200);
    assert.equal(adminResponse.payload.data[0].rider.deliveryPin, '123456');
  });
});
