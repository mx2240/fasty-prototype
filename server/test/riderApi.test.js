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
    qrReference: `legacy-order-${orderNumber}`,
    bags: [{ bagId: `BAG-${orderNumber}-01`, sequence: 1, status: 'packed', items: [] }]
  };
  return orderNumber;
}
async function prepareDelivery(orderNumber, warehouseToken) {
  const post = (path, body) => request(path, { method: 'POST', token: warehouseToken, body });
  assert.equal((await post(`/warehouse/orders/${orderNumber}/claim`)).status, 200);
  assert.equal((await post(`/warehouse/orders/${orderNumber}/pick/prd-plantain`, { quantity: 1 })).status, 200);
  assert.equal((await post(`/warehouse/orders/${orderNumber}/finish-picking`)).status, 200);
  assert.equal((await post(`/warehouse/orders/${orderNumber}/start-packing`)).status, 200);
  const bagResult = await post(`/warehouse/orders/${orderNumber}/bags`);
  assert.equal(bagResult.status, 201);
  const bagId = bagResult.payload.data.warehouse.bags[0].bagId;
  assert.equal((await post(`/warehouse/orders/${orderNumber}/bags/${bagId}/items`, { productId: 'prd-plantain', quantity: 1 })).status, 200);
  assert.equal((await post(`/warehouse/orders/${orderNumber}/bags/${bagId}/pack`)).status, 200);
  assert.equal((await post(`/warehouse/orders/${orderNumber}/ready`)).status, 200);
  assert.equal((await post(`/warehouse/orders/${orderNumber}/handover`)).status, 200);
  return bagId;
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
    assert.equal((await request(`/rider/deliveries/${orderNumber}/collect`, { method: 'POST', token: rider, body: { bagIds: [`BAG-${orderNumber}-01`] } })).status, 400);
    const legacyQr = memoryStore.orders.find((order) => order.orderNumber === orderNumber).warehouse.qrReference;
    assert.equal((await request(`/rider/deliveries/${orderNumber}/verify-qr`, {
      method: 'POST', token: rider, body: { reference: legacyQr }
    })).status, 200);
    assert.equal((await request(`/rider/deliveries/${orderNumber}/collect`, { method: 'POST', token: rider, body: { bagIds: [`BAG-${orderNumber}-01`] } })).status, 200);
    assert.equal((await request(`/rider/deliveries/${orderNumber}/deliver`, { method: 'POST', token: rider, body: { pin: '000000' } })).status, 400);
    const adminDeliveries = await request('/admin/deliveries', { token: admin });
    const pin = adminDeliveries.payload.data.find((item) => item.orderNumber === orderNumber).rider.deliveryPin;
    const delivered = await request(`/rider/deliveries/${orderNumber}/deliver`, { method: 'POST', token: rider, body: { pin } });
    assert.equal(delivered.status, 200);
    assert.equal(delivered.payload.data.status, 'delivered');
    assert.equal((await request(`/rider/deliveries/${orderNumber}/deliver`, { method: 'POST', token: rider, body: { pin } })).status, 400);
  });

  it('requires every individual bag QR, in any scan sequence, before collection', async () => {
    const customer = await login('customer.demo@fasty.example');
    const warehouse = await login('warehouse.demo@fasty.example');
    const admin = await login('admin.demo@fasty.example');
    const rider = await login('rider.demo@fasty.example');
    const orderNumber = await createDelivery(customer);
    const reset = memoryStore.orders.find((order) => order.orderNumber === orderNumber);
    reset.status = 'placed';
    reset.items = reset.items.map((item) => ({ ...item, quantity: 2, pickStatus: 'pending', pickedQuantity: 0 }));
    reset.warehouse = { stage: 'new', claimedBy: '', bags: [] };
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
    const ready = (await post(`/warehouse/orders/${orderNumber}/ready`)).payload.data;
    await post(`/warehouse/orders/${orderNumber}/handover`);
    await request(`/admin/deliveries/${orderNumber}/assign`, { method: 'POST', token: admin, body: { riderId: 'usr-rider' } });

    const bags = ready.warehouse.bags;
    assert.equal((await request(`/rider/deliveries/${orderNumber}/collect`, {
      method: 'POST', token: rider, body: { bagIds: bags.map((bag) => bag.bagId) }
    })).status, 400);
    assert.equal((await request(`/rider/deliveries/${orderNumber}/verify-qr`, {
      method: 'POST', token: rider, body: { reference: bags[1].qrReference }
    })).status, 200);
    assert.equal((await request(`/rider/deliveries/${orderNumber}/collect`, {
      method: 'POST', token: rider, body: { bagIds: bags.map((bag) => bag.bagId) }
    })).status, 400);
    assert.equal((await request(`/rider/deliveries/${orderNumber}/verify-qr`, {
      method: 'POST', token: rider, body: { reference: bags[0].qrReference }
    })).status, 200);
    assert.equal((await request(`/rider/deliveries/${orderNumber}/verify-qr`, {
      method: 'POST', token: rider, body: { reference: bags[0].qrReference }
    })).status, 409);
    const collected = await request(`/rider/deliveries/${orderNumber}/collect`, {
      method: 'POST', token: rider, body: { bagIds: [bags[1].bagId, bags[0].bagId] }
    });
    assert.equal(collected.status, 200);
    assert.equal(collected.payload.data.rider.status, 'collected');
  });

  it('rejects bag-ID-only collection for a partially migrated order', async () => {
    const customer = await login('customer.demo@fasty.example');
    const admin = await login('admin.demo@fasty.example');
    const rider = await login('rider.demo@fasty.example');
    const orderNumber = await createDelivery(customer);
    const order = memoryStore.orders.find((item) => item.orderNumber === orderNumber);
    order.warehouse.bags[0].qrReference = 'partial-migration-reference';
    await request(`/admin/deliveries/${orderNumber}/assign`, { method: 'POST', token: admin, body: { riderId: 'usr-rider' } });

    assert.equal((await request(`/rider/deliveries/${orderNumber}/collect`, {
      method: 'POST', token: rider, body: { bagIds: [order.warehouse.bags[0].bagId] }
    })).status, 400);
  });

  it('lists privacy-safe available orders and atomically lets only one rider claim', async () => {
    memoryStore.users.push({
      id: 'usr-rider-b',
      name: 'Kofi Rider B',
      email: 'rider-b.demo@fasty.example',
      role: 'rider',
      isActive: true
    });
    const customer = await login('customer.demo@fasty.example');
    const riderA = await login('rider.demo@fasty.example');
    const riderB = await login('rider-b.demo@fasty.example');
    const orderNumber = await createDelivery(customer);

    const available = await request('/rider/available-orders', { token: riderA });
    assert.equal(available.status, 200);
    assert.equal(available.payload.data[0].orderNumber, orderNumber);
    assert.equal(available.payload.data[0].customerName, undefined);
    assert.equal(available.payload.data[0].customerPhone, undefined);
    assert.equal(available.payload.data[0].deliveryAddress, undefined);

    const [first, second] = await Promise.all([
      request(`/rider/available-orders/${orderNumber}/claim`, { method: 'POST', token: riderA }),
      request(`/rider/available-orders/${orderNumber}/claim`, { method: 'POST', token: riderB })
    ]);
    assert.deepEqual([first.status, second.status].sort(), [200, 409]);
    const winner = first.status === 200 ? riderA : riderB;
    const loser = first.status === 200 ? riderB : riderA;
    const persisted = memoryStore.orders.find((order) => order.orderNumber === orderNumber);
    assert.equal(persisted.status, 'packing');
    assert.equal(persisted.rider.status, 'assigned');
    assert.equal(persisted.rider.riderId, winner === riderA ? 'usr-rider' : 'usr-rider-b');
    assert.equal((await request('/rider/deliveries', { token: winner })).payload.data[0].orderNumber, orderNumber);
    assert.equal((await request('/rider/deliveries', { token: loser })).payload.data.length, 0);
    assert.equal((await request('/rider/available-orders', { token: riderA })).payload.data.length, 0);
    assert.match((first.status === 409 ? first : second).payload.error.message, /already been claimed/i);

    const secondOrder = await createDelivery(customer);
    assert.equal((await request(`/rider/available-orders/${secondOrder}/claim`, {
      method: 'POST',
      token: customer
    })).status, 403);
  });

  it('rejects self-claim of an order already assigned through the admin workflow', async () => {
    const customer = await login('customer.demo@fasty.example');
    const admin = await login('admin.demo@fasty.example');
    const rider = await login('rider.demo@fasty.example');
    const orderNumber = await createDelivery(customer);
    assert.equal((await request(`/admin/deliveries/${orderNumber}/assign`, {
      method: 'POST',
      token: admin,
      body: { riderId: 'usr-rider' }
    })).status, 200);
    const claim = await request(`/rider/available-orders/${orderNumber}/claim`, {
      method: 'POST',
      token: rider
    });
    assert.equal(claim.status, 409);
    assert.equal((await request(`/rider/deliveries/${orderNumber}`, { token: rider })).status, 200);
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
    const issueOrder = issues.payload.data.find((order) => order.orderNumber === orderNumber);
    assert.equal(issueOrder.rider.issueNote, 'Customer did not answer at the sample address.');
    assert.equal(issueOrder.rider.issueType, 'customer_unavailable');

    const noNoteOrder = await createDelivery(customer);
    await request(`/admin/deliveries/${noNoteOrder}/assign`, {
      method: 'POST',
      token: admin,
      body: { riderId: 'usr-rider' }
    });
    const noNoteIssue = await request(`/rider/deliveries/${noNoteOrder}/issue`, {
      method: 'POST',
      token: rider,
      body: { issueType: 'delivery_delay' }
    });
    assert.equal(noNoteIssue.status, 200);
    const refreshedIssues = await request('/admin/deliveries/issues', { token: admin });
    const noNoteRecord = refreshedIssues.payload.data.find((order) => order.orderNumber === noNoteOrder);
    assert.equal(noNoteRecord.rider.issueNote, '');
  });

  it('supports the real warehouse-to-admin-to-rider visibility workflow', async () => {
    memoryStore.users.push({
      id: 'usr-rider-b',
      name: 'Kofi Rider B',
      email: 'rider-b.demo@fasty.example',
      role: 'rider',
      isActive: true
    }, {
      id: 'usr-rider-inactive',
      name: 'Inactive Rider',
      email: 'inactive-rider.demo@fasty.example',
      role: 'rider',
      isActive: false
    });
    const customer = await login('customer.demo@fasty.example');
    const warehouse = await login('warehouse.demo@fasty.example');
    const admin = await login('admin.demo@fasty.example');
    const riderA = await login('rider.demo@fasty.example');
    const riderB = await login('rider-b.demo@fasty.example');
    const orderNumber = await createDelivery(customer);
    const unreadyOrder = memoryStore.orders.find((order) => order.orderNumber === orderNumber);
    unreadyOrder.status = 'placed';
    unreadyOrder.warehouse = { stage: 'new', claimedBy: '', bags: [] };

    assert.equal((await request(`/admin/deliveries/${orderNumber}/assign`, {
      method: 'POST',
      token: admin,
      body: { riderId: 'usr-rider' }
    })).status, 400);
    assert.equal((await request(`/admin/deliveries/${orderNumber}/assign`, {
      method: 'POST',
      token: customer,
      body: { riderId: 'usr-rider' }
    })).status, 403);

    const bagId = await prepareDelivery(orderNumber, warehouse);
    const adminList = await request('/admin/deliveries', { token: admin });
    assert.equal(adminList.status, 200);
    const listed = adminList.payload.data.find((order) => order.orderNumber === orderNumber);
    assert.equal(listed.warehouse.stage, 'ready_dispatch');
    assert.ok(listed.warehouse.handedOverAt);

    assert.equal((await request(`/admin/deliveries/${orderNumber}/assign`, {
      method: 'POST',
      token: admin,
      body: { riderId: 'usr-rider-inactive' }
    })).status, 400);
    assert.equal((await request(`/admin/deliveries/${orderNumber}/assign`, {
      method: 'POST',
      token: admin,
      body: { riderId: 'usr-rider' }
    })).status, 200);
    assert.equal((await request(`/admin/deliveries/${orderNumber}/assign`, {
      method: 'POST',
      token: admin,
      body: { riderId: 'usr-rider' }
    })).status, 409);

    const riderAList = await request('/rider/deliveries?status=assigned', { token: riderA });
    assert.ok(riderAList.payload.data.some((order) => order.orderNumber === orderNumber));
    assert.equal(riderAList.payload.data.find((order) => order.orderNumber === orderNumber).rider.deliveryPin, undefined);
    const riderBList = await request('/rider/deliveries', { token: riderB });
    assert.equal(riderBList.payload.data.some((order) => order.orderNumber === orderNumber), false);

    const bagReference = memoryStore.orders.find((item) => item.orderNumber === orderNumber)
      .warehouse.bags[0].qrReference;
    assert.equal((await request(`/rider/deliveries/${orderNumber}/verify-qr`, {
      method: 'POST',
      token: riderA,
      body: { reference: bagReference }
    })).status, 200);
    assert.equal((await request(`/rider/deliveries/${orderNumber}/collect`, {
      method: 'POST',
      token: riderA,
      body: { bagIds: [bagId] }
    })).status, 200);
  });
});
