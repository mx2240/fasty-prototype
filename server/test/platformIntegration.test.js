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
  const result = await request('/auth/demo-login', { method: 'POST', body: { email } });
  assert.equal(result.status, 200);
  return result.payload.data.demoToken;
}

async function createOrder(token, fulfilmentMethod = 'delivery') {
  const result = await request('/orders', {
    method: 'POST',
    token,
    body: {
      customerName: 'Platform QA Customer',
      customerPhone: '000-000-0000',
      fulfilmentMethod,
      deliveryArea: fulfilmentMethod === 'delivery' ? 'Adum, Kumasi' : '',
      deliveryAddress: fulfilmentMethod === 'delivery' ? 'Platform QA Street' : '',
      paymentMethod: 'momo_mtn_simulated',
      items: [{ productId: 'prd-plantain', quantity: 1 }],
      demoToken: token
    }
  });
  assert.equal(result.status, 201);
  return result.payload.data;
}

async function prepare(orderNumber, warehouseToken, finalAction, finalBody) {
  const post = (path, body) => request(path, { method: 'POST', token: warehouseToken, body });
  assert.equal((await post(`/warehouse/orders/${orderNumber}/claim`)).status, 200);
  assert.equal((await post(`/warehouse/orders/${orderNumber}/pick/prd-plantain`, { quantity: 1 })).status, 200);
  assert.equal((await post(`/warehouse/orders/${orderNumber}/finish-picking`)).status, 200);
  assert.equal((await post(`/warehouse/orders/${orderNumber}/start-packing`)).status, 200);
  const bagResult = await post(`/warehouse/orders/${orderNumber}/bags`);
  assert.equal(bagResult.status, 201);
  const bagId = bagResult.payload.data.warehouse.bags[0].bagId;
  assert.equal((await post(`/warehouse/orders/${orderNumber}/bags/${bagId}/items`, {
    productId: 'prd-plantain',
    quantity: 1
  })).status, 200);
  assert.equal((await post(`/warehouse/orders/${orderNumber}/bags/${bagId}/pack`)).status, 200);
  assert.equal((await post(`/warehouse/orders/${orderNumber}/ready`)).status, 200);
  const resolvedFinalBody = typeof finalBody === 'function' ? await finalBody() : finalBody;
  assert.equal((await post(`/warehouse/orders/${orderNumber}/${finalAction}`, resolvedFinalBody)).status, 200);
  return bagId;
}

before(async () => {
  server = createApp().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));
beforeEach(() => memoryStore.reset());

describe('platform integration workflows', () => {
  it('keeps the shared status synchronized across admin, warehouse, rider and customer views', async () => {
    const customer = await login('customer.demo@fasty.example');
    const warehouse = await login('warehouse.demo@fasty.example');
    const admin = await login('admin.demo@fasty.example');
    const rider = await login('rider.demo@fasty.example');
    const order = await createOrder(customer);

    const readCustomerOrder = async () => request(`/orders/${order.orderNumber}`, { token: customer });
    assert.equal((await readCustomerOrder()).payload.data.status, 'placed');

    const confirmed = await request(`/admin/orders/${order.orderNumber}`, {
      method: 'PATCH',
      token: admin,
      body: { status: 'confirmed' }
    });
    assert.equal(confirmed.status, 200);
    assert.equal(confirmed.payload.data.status, 'confirmed');
    assert.equal((await readCustomerOrder()).payload.data.status, 'confirmed');

    await request(`/warehouse/orders/${order.orderNumber}/claim`, {
      method: 'POST',
      token: warehouse
    });
    await request(`/warehouse/orders/${order.orderNumber}/pick/prd-plantain`, {
      method: 'POST',
      token: warehouse,
      body: { quantity: 1 }
    });
    await request(`/warehouse/orders/${order.orderNumber}/finish-picking`, {
      method: 'POST',
      token: warehouse
    });
    const packing = await request(`/warehouse/orders/${order.orderNumber}/start-packing`, {
      method: 'POST',
      token: warehouse
    });
    assert.equal(packing.payload.data.status, 'packing');
    assert.equal((await readCustomerOrder()).payload.data.status, 'packing');

    const bagResult = await request(`/warehouse/orders/${order.orderNumber}/bags`, {
      method: 'POST',
      token: warehouse
    });
    const bagId = bagResult.payload.data.warehouse.bags[0].bagId;
    await request(`/warehouse/orders/${order.orderNumber}/bags/${bagId}/items`, {
      method: 'POST',
      token: warehouse,
      body: { productId: 'prd-plantain', quantity: 1 }
    });
    await request(`/warehouse/orders/${order.orderNumber}/bags/${bagId}/pack`, {
      method: 'POST',
      token: warehouse
    });
    await request(`/warehouse/orders/${order.orderNumber}/ready`, {
      method: 'POST',
      token: warehouse
    });
    await request(`/warehouse/orders/${order.orderNumber}/handover`, {
      method: 'POST',
      token: warehouse
    });
    await request(`/admin/deliveries/${order.orderNumber}/assign`, {
      method: 'POST',
      token: admin,
      body: { riderId: 'usr-rider' }
    });
    const assigned = await request('/admin/deliveries', { token: admin });
    const deliveryPin = assigned.payload.data.find(
      (item) => item.orderNumber === order.orderNumber
    ).rider.deliveryPin;

    const bagReference = memoryStore.orders.find((item) => item.orderNumber === order.orderNumber)
      .warehouse.bags[0].qrReference;
    assert.equal((await request(`/rider/deliveries/${order.orderNumber}/verify-qr`, {
      method: 'POST',
      token: rider,
      body: { reference: bagReference }
    })).status, 200);
    const collected = await request(`/rider/deliveries/${order.orderNumber}/collect`, {
      method: 'POST',
      token: rider,
      body: { bagIds: [bagId] }
    });
    assert.equal(collected.payload.data.status, 'out_for_delivery');
    assert.equal((await readCustomerOrder()).payload.data.status, 'out_for_delivery');

    const delivered = await request(`/rider/deliveries/${order.orderNumber}/deliver`, {
      method: 'POST',
      token: rider,
      body: { pin: deliveryPin }
    });
    assert.equal(delivered.payload.data.status, 'delivered');
    assert.equal((await readCustomerOrder()).payload.data.status, 'delivered');
  });

  it('completes delivery through real warehouse handover and rider verification', async () => {
    const customer = await login('customer.demo@fasty.example');
    const warehouse = await login('warehouse.demo@fasty.example');
    const admin = await login('admin.demo@fasty.example');
    const rider = await login('rider.demo@fasty.example');
    const order = await createOrder(customer);
    const initialProduct = memoryStore.products.find((product) => product.id === 'prd-plantain');
    const initialStock = initialProduct.stock;

    const bagId = await prepare(order.orderNumber, warehouse, 'handover');
    const eligible = await request('/admin/deliveries', { token: admin });
    assert.ok(eligible.payload.data.some((item) => item.orderNumber === order.orderNumber));

    const assigned = await request(`/admin/deliveries/${order.orderNumber}/assign`, {
      method: 'POST',
      token: admin,
      body: { riderId: 'usr-rider' }
    });
    assert.equal(assigned.status, 200);

    const riderQueue = await request('/rider/deliveries?status=assigned', { token: rider });
    assert.ok(riderQueue.payload.data.some((item) => item.orderNumber === order.orderNumber));
    assert.equal(riderQueue.payload.data.find((item) => item.orderNumber === order.orderNumber).rider.deliveryPin, undefined);

    const bagReference = memoryStore.orders.find((item) => item.orderNumber === order.orderNumber)
      .warehouse.bags[0].qrReference;
    assert.equal((await request(`/rider/deliveries/${order.orderNumber}/verify-qr`, {
      method: 'POST',
      token: rider,
      body: { reference: bagReference }
    })).status, 200);
    const collected = await request(`/rider/deliveries/${order.orderNumber}/collect`, {
      method: 'POST',
      token: rider,
      body: { bagIds: [bagId] }
    });
    assert.equal(collected.status, 200);
    assert.equal(collected.payload.data.status, 'out_for_delivery');

    const adminDeliveries = await request('/admin/deliveries', { token: admin });
    const assignedRecord = adminDeliveries.payload.data.find((item) => item.orderNumber === order.orderNumber);
    assert.ok(assignedRecord?.rider?.deliveryPin);
    const customerAssignedView = await request(`/orders/${order.orderNumber}`, { token: customer });
    assert.equal(customerAssignedView.payload.data.rider.deliveryPin, assignedRecord.rider.deliveryPin);
    const unauthenticatedOrder = await request(`/orders/${order.orderNumber}`);
    assert.equal(unauthenticatedOrder.status, 401);
    const publicOrder = await request(`/orders/${order.orderNumber}`, { token: customer });
    assert.equal(publicOrder.status, 200);
    assert.equal(publicOrder.payload.data.rider?.deliveryPin, assignedRecord.rider.deliveryPin);
    const delivered = await request(`/rider/deliveries/${order.orderNumber}/deliver`, {
      method: 'POST',
      token: rider,
      body: { pin: assignedRecord.rider.deliveryPin }
    });
    assert.equal(delivered.status, 200);
    assert.equal(delivered.payload.data.status, 'delivered');
    const completedCustomerView = await request(`/orders/${order.orderNumber}`, { token: customer });
    assert.equal(completedCustomerView.payload.data.rider?.deliveryPin, undefined);
    assert.equal(delivered.payload.data.inventoryCommittedAt !== undefined, true);
    assert.equal(memoryStore.products.find((product) => product.id === 'prd-plantain').stock, initialStock - 1);
    assert.equal(memoryStore.products.find((product) => product.id === 'prd-plantain').reserved, 0);

    const activity = await request(`/warehouse/activity?orderNumber=${order.orderNumber}`, { token: warehouse });
    assert.ok(activity.payload.data.some((event) => event.type === 'dispatch_handover'));
    assert.ok(activity.payload.data.some((event) => event.type === 'rider_collected'));
    assert.ok(activity.payload.data.some((event) => event.type === 'delivery_completed'));
  });

  it('completes pickup without rider assignment and commits inventory', async () => {
    const customer = await login('customer.demo@fasty.example');
    const warehouse = await login('warehouse.demo@fasty.example');
    const order = await createOrder(customer, 'pickup');
    const initialStock = memoryStore.products.find((product) => product.id === 'prd-plantain').stock;

    await prepare(order.orderNumber, warehouse, 'pickup', async () => {
      const tracking = await request(`/orders/${order.orderNumber}`, { token: customer });
      return { verification: tracking.payload.data.warehouse.pickupPin };
    });
    const riderQueue = await request('/rider/overview', { token: await login('rider.demo@fasty.example') });
    assert.equal(riderQueue.status, 200);
    assert.equal(riderQueue.payload.data.assigned.some((item) => item.orderNumber === order.orderNumber), false);

    const fetched = await request(`/warehouse/orders/${order.orderNumber}`, { token: warehouse });
    assert.equal(fetched.status, 200);
    assert.equal(fetched.payload.data.status, 'delivered');
    assert.equal(fetched.payload.data.warehouse.stage, 'collected');
    assert.equal(memoryStore.products.find((product) => product.id === 'prd-plantain').stock, initialStock - 1);
    assert.equal(memoryStore.products.find((product) => product.id === 'prd-plantain').reserved, 0);
  });

  it('keeps processing active while a cancellation request awaits review', async () => {
    const customer = await login('customer.demo@fasty.example');
    const warehouse = await login('warehouse.demo@fasty.example');
    const admin = await login('admin.demo@fasty.example');
    const order = await createOrder(customer);

    assert.equal((await request(`/warehouse/orders/${order.orderNumber}/claim`, {
      method: 'POST',
      token: warehouse
    })).status, 200);
    const pending = await request(`/orders/${order.orderNumber}/cancel`, {
      method: 'POST',
      token: customer,
      body: { reason: 'changed_mind' }
    });
    assert.equal(pending.status, 200);
    assert.equal(pending.payload.data.status, 'cancellation_requested');
    assert.equal(pending.payload.data.cancellation.status, 'pending');

    assert.equal((await request(`/warehouse/orders/${order.orderNumber}/pick/prd-plantain`, {
      method: 'POST',
      token: warehouse,
      body: { quantity: 1 }
    })).status, 409);
    const rejected = await request(`/admin/orders/${order.orderNumber}/cancellation`, {
      method: 'POST',
      token: admin,
      body: { decision: 'reject', note: 'Processing continued.' }
    });
    assert.equal(rejected.status, 200);
    assert.equal(rejected.payload.data.status, 'placed');
    assert.equal(rejected.payload.data.cancellation.status, 'rejected');
    assert.equal(memoryStore.products.find((product) => product.id === 'prd-plantain').reserved, 1);
  });
});
