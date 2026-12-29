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

function addSecondCustomer() {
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
}

async function createOrder(customerToken, fulfilmentMethod) {
  const result = await request('/orders', {
    method: 'POST',
    token: customerToken,
    body: {
      customerName: 'Pickup Workflow Customer',
      customerPhone: '000-000-0000',
      fulfilmentMethod,
      deliveryArea: fulfilmentMethod === 'delivery' ? 'Adum, Kumasi' : '',
      deliveryAddress: fulfilmentMethod === 'delivery' ? 'Pickup Test Street, Adum' : '',
      paymentMethod: 'momo_mtn_simulated',
      items: [{ productId: 'prd-plantain', quantity: 1 }],
      demoToken: customerToken
    }
  });
  assert.equal(result.status, 201);
  return result.payload.data;
}

async function advanceToReady(orderNumber, warehouseToken) {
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
  return bagId;
}

before(async () => {
  server = createApp().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));
beforeEach(() => memoryStore.reset());

describe('customer pickup PIN verification workflow', () => {
  it('generates a unique six-digit pickup PIN only when an order becomes ready', async () => {
    const customer = await login('customer.demo@fasty.example');
    const warehouse = await login('warehouse.demo@fasty.example');
    const first = await createOrder(customer, 'pickup');
    const second = await createOrder(customer, 'pickup');

    const beforeReady = await request(`/orders/${first.orderNumber}`, { token: customer });
    assert.equal(beforeReady.status, 200);
    assert.equal(beforeReady.payload.data.warehouse?.pickupPin, undefined);
    const firstRecord = memoryStore.orders.find((order) => order.orderNumber === first.orderNumber);
    assert.equal(firstRecord.warehouse?.pickupPin || '', '');

    await advanceToReady(first.orderNumber, warehouse);
    await advanceToReady(second.orderNumber, warehouse);

    const firstTracking = await request(`/orders/${first.orderNumber}`, { token: customer });
    const secondTracking = await request(`/orders/${second.orderNumber}`, { token: customer });
    const firstPin = firstTracking.payload.data.warehouse.pickupPin;
    const secondPin = secondTracking.payload.data.warehouse.pickupPin;
    assert.match(firstPin, /^\d{6}$/);
    assert.match(secondPin, /^\d{6}$/);
    assert.notEqual(firstPin, secondPin);

    // Polling/refreshing must not rotate the persisted PIN.
    const refreshed = await request(`/orders/${first.orderNumber}`, { token: customer });
    const refreshedWarehouse = await request(`/warehouse/orders/${first.orderNumber}`, { token: warehouse });
    assert.equal(refreshed.payload.data.warehouse.pickupPin, firstPin);
    assert.equal(refreshedWarehouse.payload.data.warehouse.pickupPin, undefined);
    const firstPersisted = memoryStore.orders.find((order) => order.orderNumber === first.orderNumber);
    assert.equal(firstPersisted.warehouse.pickupPin, firstPin);

    // Marking ready a second time is rejected and does not regenerate the PIN.
    const duplicateReady = await request(`/warehouse/orders/${first.orderNumber}/ready`, {
      method: 'POST',
      token: warehouse
    });
    assert.equal(duplicateReady.status, 400);
    assert.equal(firstPersisted.warehouse.pickupPin, firstPin);
  });

  it('shows the unused pickup PIN only to the owning customer', async () => {
    addSecondCustomer();
    const customer = await login('customer.demo@fasty.example');
    const otherCustomer = await login('customer-b.demo@fasty.example');
    const warehouse = await login('warehouse.demo@fasty.example');
    const admin = await login('admin.demo@fasty.example');
    const order = await createOrder(customer, 'pickup');
    await advanceToReady(order.orderNumber, warehouse);

    const ownerView = await request(`/orders/${order.orderNumber}`, { token: customer });
    assert.equal(ownerView.status, 200);
    const pin = ownerView.payload.data.warehouse.pickupPin;
    assert.match(pin, /^\d{6}$/);
    assert.equal(ownerView.payload.data.warehouse.pickupPinUsedAt, null);

    const otherView = await request(`/orders/${order.orderNumber}`, { token: otherCustomer });
    assert.equal(otherView.status, 403);
    assert.equal(JSON.stringify(otherView.payload).includes('pickupPin'), false);

    const publicView = await request(`/orders/${order.orderNumber}`);
    assert.equal(publicView.status, 401);

    const warehouseDetail = await request(`/warehouse/orders/${order.orderNumber}`, { token: warehouse });
    const warehouseList = await request('/warehouse/orders?queue=pickup', { token: warehouse });
    const adminDetail = await request(`/admin/orders/${order.orderNumber}`, { token: admin });
    const adminList = await request('/admin/orders', { token: admin });
    for (const response of [warehouseDetail, warehouseList, adminDetail, adminList]) {
      assert.equal(response.status, 200);
      assert.equal(JSON.stringify(response.payload).includes('"pickupPin"'), false);
      assert.equal(JSON.stringify(response.payload).includes(pin), false);
    }
  });

  it('accepts the correct PIN, records verifier, commits inventory and hides the PIN', async () => {
    const customer = await login('customer.demo@fasty.example');
    const warehouse = await login('warehouse.demo@fasty.example');
    const initialStock = memoryStore.products.find((product) => product.id === 'prd-plantain').stock;
    const order = await createOrder(customer, 'pickup');
    await advanceToReady(order.orderNumber, warehouse);
    const tracking = await request(`/orders/${order.orderNumber}`, { token: customer });
    const pin = tracking.payload.data.warehouse.pickupPin;

    const verified = await request(`/warehouse/orders/${order.orderNumber}/pickup`, {
      method: 'POST',
      token: warehouse,
      body: { verification: pin }
    });
    assert.equal(verified.status, 200);
    assert.equal(verified.payload.data.status, 'delivered');
    assert.equal(verified.payload.data.fulfilmentMethod, 'pickup');
    assert.equal(verified.payload.data.warehouse.stage, 'collected');
    assert.equal(verified.payload.data.warehouse.pickupVerifiedBy, 'usr-warehouse');
    assert.ok(verified.payload.data.warehouse.pickupVerifiedAt);
    assert.ok(verified.payload.data.warehouse.pickupPinUsedAt);
    assert.equal(verified.payload.data.warehouse.pickupPin, undefined);

    const afterView = await request(`/orders/${order.orderNumber}`, { token: customer });
    assert.equal(afterView.status, 200);
    assert.equal(afterView.payload.data.status, 'delivered');
    assert.equal(afterView.payload.data.warehouse.stage, 'collected');
    assert.equal(afterView.payload.data.warehouse.pickupPin, undefined);

    const product = memoryStore.products.find((item) => item.id === 'prd-plantain');
    assert.equal(product.stock, initialStock - 1);
    assert.equal(product.reserved, 0);
  });

  it('rejects a random PIN and leaves the order ready for collection', async () => {
    const customer = await login('customer.demo@fasty.example');
    const warehouse = await login('warehouse.demo@fasty.example');
    const order = await createOrder(customer, 'pickup');
    await advanceToReady(order.orderNumber, warehouse);
    const tracking = await request(`/orders/${order.orderNumber}`, { token: customer });
    const pin = tracking.payload.data.warehouse.pickupPin;
    const wrongPin = pin === '000000' ? '999999' : '000000';

    const rejected = await request(`/warehouse/orders/${order.orderNumber}/pickup`, {
      method: 'POST',
      token: warehouse,
      body: { verification: wrongPin }
    });
    assert.equal(rejected.status, 400);

    const refreshed = await request(`/warehouse/orders/${order.orderNumber}`, { token: warehouse });
    assert.equal(refreshed.payload.data.status, 'packing');
    assert.equal(refreshed.payload.data.warehouse.stage, 'ready_pickup');
    const stillVisible = await request(`/orders/${order.orderNumber}`, { token: customer });
    assert.equal(stillVisible.payload.data.warehouse.pickupPin, pin);
  });

  it('rejects verification before the order is ready', async () => {
    const customer = await login('customer.demo@fasty.example');
    const warehouse = await login('warehouse.demo@fasty.example');
    const order = await createOrder(customer, 'pickup');

    const early = await request(`/warehouse/orders/${order.orderNumber}/pickup`, {
      method: 'POST',
      token: warehouse,
      body: { verification: '123456' }
    });
    assert.equal(early.status, 400);
    const fetched = await request(`/warehouse/orders/${order.orderNumber}`, { token: warehouse });
    assert.equal(fetched.payload.data.status, 'placed');
    assert.equal(fetched.payload.data.warehouse.stage, 'new');
  });

  it('rejects pickup verification for delivery orders', async () => {
    const customer = await login('customer.demo@fasty.example');
    const warehouse = await login('warehouse.demo@fasty.example');
    const order = await createOrder(customer, 'delivery');
    await advanceToReady(order.orderNumber, warehouse);
    const record = memoryStore.orders.find((item) => item.orderNumber === order.orderNumber);
    // Even if a pickup PIN is present on a delivery record, pickup verification must refuse it.
    record.warehouse.pickupPin = '654321';

    const rejected = await request(`/warehouse/orders/${order.orderNumber}/pickup`, {
      method: 'POST',
      token: warehouse,
      body: { verification: '654321' }
    });
    assert.equal(rejected.status, 400);
    assert.equal(record.status, 'packing');
    assert.equal(record.warehouse.stage, 'ready_dispatch');
  });

  it('rejects reused PINs and prevents simultaneous duplicate collection', async () => {
    const customer = await login('customer.demo@fasty.example');
    const warehouse = await login('warehouse.demo@fasty.example');
    const order = await createOrder(customer, 'pickup');
    await advanceToReady(order.orderNumber, warehouse);
    const tracking = await request(`/orders/${order.orderNumber}`, { token: customer });
    const pin = tracking.payload.data.warehouse.pickupPin;
    const initialStock = memoryStore.products.find((product) => product.id === 'prd-plantain').stock;

    const [first, second] = await Promise.all([
      request(`/warehouse/orders/${order.orderNumber}/pickup`, {
        method: 'POST',
        token: warehouse,
        body: { verification: pin }
      }),
      request(`/warehouse/orders/${order.orderNumber}/pickup`, {
        method: 'POST',
        token: warehouse,
        body: { verification: pin }
      })
    ]);
    const statuses = [first.status, second.status].sort();
    assert.deepEqual(statuses, [200, 400]);
    assert.equal(memoryStore.products.find((product) => product.id === 'prd-plantain').stock, initialStock - 1);

    const reused = await request(`/warehouse/orders/${order.orderNumber}/pickup`, {
      method: 'POST',
      token: warehouse,
      body: { verification: pin }
    });
    assert.equal(reused.status, 400);
    const fetched = await request(`/warehouse/orders/${order.orderNumber}`, { token: warehouse });
    assert.equal(fetched.payload.data.status, 'delivered');
    assert.equal(fetched.payload.data.warehouse.stage, 'collected');
    assert.equal(memoryStore.products.find((product) => product.id === 'prd-plantain').stock, initialStock - 1);
  });

  it('persists successful collection after a page refresh', async () => {
    const customer = await login('customer.demo@fasty.example');
    const warehouse = await login('warehouse.demo@fasty.example');
    const order = await createOrder(customer, 'pickup');
    await advanceToReady(order.orderNumber, warehouse);
    const tracking = await request(`/orders/${order.orderNumber}`, { token: customer });
    const pin = tracking.payload.data.warehouse.pickupPin;

    const verified = await request(`/warehouse/orders/${order.orderNumber}/pickup`, {
      method: 'POST',
      token: warehouse,
      body: { verification: pin }
    });
    assert.equal(verified.status, 200);

    // Simulate reloading tracking and warehouse detail from the persisted record.
    const customerRefresh = await request(`/orders/${order.orderNumber}`, { token: customer });
    const warehouseRefresh = await request(`/warehouse/orders/${order.orderNumber}`, { token: warehouse });
    assert.equal(customerRefresh.status, 200);
    assert.equal(warehouseRefresh.status, 200);
    for (const view of [customerRefresh.payload.data, warehouseRefresh.payload.data]) {
      assert.equal(view.status, 'delivered');
      assert.equal(view.fulfilmentMethod, 'pickup');
      assert.equal(view.warehouse.stage, 'collected');
      assert.equal(view.warehouse.pickupVerifiedBy, 'usr-warehouse');
      assert.ok(view.warehouse.pickupVerifiedAt);
      assert.equal(view.warehouse.pickupPin, undefined);
    }
  });

  it('preserves existing delivery PIN verification and keeps delivery orders free of pickup PINs', async () => {
    const customer = await login('customer.demo@fasty.example');
    const warehouse = await login('warehouse.demo@fasty.example');
    const admin = await login('admin.demo@fasty.example');
    const rider = await login('rider.demo@fasty.example');
    const order = await createOrder(customer, 'delivery');
    const bagId = await advanceToReady(order.orderNumber, warehouse);
    const deliveryRecord = memoryStore.orders.find((item) => item.orderNumber === order.orderNumber);
    assert.equal(deliveryRecord.warehouse.stage, 'ready_dispatch');
    assert.equal(deliveryRecord.warehouse.pickupPin || '', '');

    assert.equal((await request(`/warehouse/orders/${order.orderNumber}/handover`, {
      method: 'POST',
      token: warehouse
    })).status, 200);
    const assigned = await request(`/admin/deliveries/${order.orderNumber}/assign`, {
      method: 'POST',
      token: admin,
      body: { riderId: 'usr-rider' }
    });
    assert.equal(assigned.status, 200);

    const adminDeliveries = await request('/admin/deliveries', { token: admin });
    const deliveryPin = adminDeliveries.payload.data
      .find((item) => item.orderNumber === order.orderNumber).rider.deliveryPin;
    assert.match(deliveryPin, /^\d{6}$/);

    const riderList = await request('/rider/deliveries', { token: rider });
    const riderOrder = riderList.payload.data.find((item) => item.orderNumber === order.orderNumber);
    assert.equal(riderOrder.rider.deliveryPin, undefined);

    const legacyReference = deliveryRecord.warehouse.qrReference;
    assert.equal((await request(`/rider/deliveries/${order.orderNumber}/verify-qr`, {
      method: 'POST',
      token: rider,
      body: { reference: legacyReference }
    })).status, 200);
    const collected = await request(`/rider/deliveries/${order.orderNumber}/collect`, {
      method: 'POST',
      token: rider,
      body: { bagIds: [bagId] }
    });
    assert.equal(collected.status, 200);

    const wrongDeliveryPin = deliveryPin === '000000' ? '999999' : '000000';
    assert.equal((await request(`/rider/deliveries/${order.orderNumber}/deliver`, {
      method: 'POST',
      token: rider,
      body: { pin: wrongDeliveryPin }
    })).status, 400);
    assert.equal((await request(`/rider/deliveries/${order.orderNumber}/deliver`, {
      method: 'POST',
      token: rider,
      body: { pin: deliveryPin }
    })).status, 200);

    const customerView = await request(`/orders/${order.orderNumber}`, { token: customer });
    assert.equal(customerView.payload.data.status, 'delivered');
    assert.equal(customerView.payload.data.fulfilmentMethod, 'delivery');
    assert.equal(customerView.payload.data.rider.deliveryPin, undefined);
    assert.equal(customerView.payload.data.warehouse.pickupPin, undefined);
  });
});
