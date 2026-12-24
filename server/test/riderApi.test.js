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
  const response = await fetch(`${baseUrl}/api/v1${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: response.status, payload: await response.json() };
}
async function login(email) {
  return (await request('/auth/demo-login', { method: 'POST', body: { email } })).payload.data.demoToken;
}
async function createDelivery(customerToken) {
  const result = await request('/orders', {
    method: 'POST',
    token: customerToken,
    body: {
      customerName: 'Rider Test Customer',
      customerPhone: '000-000-0000',
      fulfilmentMethod: 'delivery',
      deliveryArea: 'Adum, Kumasi',
      deliveryAddress: 'Sample Rider Street, Adum',
      paymentMethod: 'momo_mtn_simulated',
      items: [{ productId: 'prd-plantain', quantity: 1 }]
    }
  });
  assert.equal(result.status, 201);
  const orderNumber = result.payload.data.orderNumber;
  const order = memoryStore.orders.find((item) => item.orderNumber === orderNumber);
  order.status = 'packing';
  order.warehouse = {
    ...(order.warehouse || {}),
    stage: 'ready_dispatch',
    handedOverAt: new Date().toISOString(),
    bags: [{ bagId: `BAG-${orderNumber}-01`, sequence: 1, status: 'packed', items: [] }]
  };
  return orderNumber;
}
before(async () => {
  server = createApp().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise((resolve) => server.close(resolve)));
beforeEach(() => memoryStore.reset());

describe('rider operations API', () => {
  it('protects rider routes and limits rider access to assigned deliveries', async () => {
    const customer = await login('customer.demo@fasty.example');
    const rider = await login('rider.demo@fasty.example');
    assert.equal((await request('/rider/overview')).status, 401);
    assert.equal((await request('/rider/overview', { token: customer })).status, 403);
    assert.equal((await request('/rider/overview', { token: rider })).status, 200);
  });

  it('assigns only after warehouse handover and verifies bags before collection', async () => {
    const customer = await login('customer.demo@fasty.example');
    const admin = await login('admin.demo@fasty.example');
    const rider = await login('rider.demo@fasty.example');
    const orderNumber = await createDelivery(customer);
    assert.equal((await request(`/admin/deliveries/${orderNumber}/assign`, { method: 'POST', token: admin, body: { riderId: 'usr-rider' } })).status, 200);
    assert.equal((await request(`/rider/deliveries/${orderNumber}/collect`, { method: 'POST', token: rider, body: { bagIds: ['WRONG-BAG'] } })).status, 400);
    assert.equal((await request(`/rider/deliveries/${orderNumber}/collect`, { method: 'POST', token: rider, body: { bagIds: [`BAG-${orderNumber}-01`] } })).status, 200);
    assert.equal((await request(`/rider/deliveries/${orderNumber}/deliver`, { method: 'POST', token: rider, body: { pin: '000000' } })).status, 400);
    const publicOrder = await request(`/orders/${orderNumber}`);
    const pin = publicOrder.payload.data.rider.deliveryPin;
    const delivered = await request(`/rider/deliveries/${orderNumber}/deliver`, { method: 'POST', token: rider, body: { pin } });
    assert.equal(delivered.status, 200);
    assert.equal(delivered.payload.data.status, 'delivered');
    assert.equal((await request(`/rider/deliveries/${orderNumber}/deliver`, { method: 'POST', token: rider, body: { pin } })).status, 400);
  });

  it('records delivery issues for admin review', async () => {
    const customer = await login('customer.demo@fasty.example');
    const admin = await login('admin.demo@fasty.example');
    const rider = await login('rider.demo@fasty.example');
    const orderNumber = await createDelivery(customer);
    await request(`/admin/deliveries/${orderNumber}/assign`, { method: 'POST', token: admin, body: { riderId: 'usr-rider' } });
    const issue = await request(`/rider/deliveries/${orderNumber}/issue`, { method: 'POST', token: rider, body: { issueType: 'customer_unavailable', note: 'Customer did not answer at the sample address.' } });
    assert.equal(issue.status, 200);
    const issues = await request('/admin/deliveries/issues', { token: admin });
    assert.ok(issues.payload.data.some((order) => order.orderNumber === orderNumber));
  });
});
