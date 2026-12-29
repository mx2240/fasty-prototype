import assert from 'node:assert/strict';
import { after, afterEach, before, describe, it } from 'node:test';
import { randomUUID } from 'node:crypto';

process.env.NODE_ENV = 'test';
process.env.DB_MODE = 'mongodb';

let context;
let server;
let baseUrl;
let Product;
let Order;
let User;
let createApp;
let createMongoIntegrationContext;
let inventoryRepository;

const createdProducts = new Set();
const createdOrders = new Set();
const createdEmails = new Set();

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

function unique(label) {
  return `mongo-${label}-${Date.now()}-${randomUUID().slice(0, 8)}`;
}

async function createProduct(label, { stock = 10, reserved = 0 } = {}) {
  const slug = unique(label).toLowerCase();
  const product = await Product.create({
    slug,
    name: `Mongo Integration ${label}`,
    category: 'Integration Tests',
    unit: 'unit',
    priceGhs: 10,
    stock,
    reserved,
    sku: `SKU-${slug.slice(-12)}`,
    barcode: String(Math.floor(10000000 + Math.random() * 90000000)),
    isActive: true
  });
  createdProducts.add(product._id.toString());
  return product;
}

async function createCustomer(label) {
  const email = `${unique(label).toLowerCase()}@example.test`;
  createdEmails.add(email);
  const response = await request('/auth/register', {
    method: 'POST',
    body: {
      name: `Mongo ${label}`,
      email,
      password: 'integration-password-123',
      phone: '000-000-0000'
    }
  });
  assert.equal(response.status, 201);
  return { email, token: response.payload.data.token };
}

function orderBody(productId, quantity = 1, label = 'Order') {
  return {
    customerName: `Mongo ${label}`,
    customerPhone: '000-000-0000',
    fulfilmentMethod: 'pickup',
    paymentMethod: 'momo_mtn_simulated',
    items: [{ productId, quantity }]
  };
}

async function createOrder(productId, { quantity = 1, token, label = 'Order', items } = {}) {
  const response = await request('/orders', {
    method: 'POST',
    token,
    body: {
      ...orderBody(productId, quantity, label),
      ...(items ? { items } : {}),
      ...(token ? { demoToken: token } : {})
    }
  });
  if (response.status === 201) createdOrders.add(response.payload.data.orderNumber);
  return response;
}

function productId(product) {
  return product._id.toString();
}

async function productState(productId) {
  const product = await Product.findById(productId).lean();
  assert.ok(product, `Expected product ${productId} to exist`);
  assert.ok(product.stock >= product.reserved);
  assert.ok(product.reserved >= 0);
  return product;
}

async function assertProductState(productId, expected) {
  const product = await productState(productId);
  for (const [key, value] of Object.entries(expected)) assert.equal(product[key], value, key);
  return product;
}

before(async () => {
  ({ createMongoIntegrationContext } = await import('./helper.js'));
  context = await createMongoIntegrationContext();
  ({ Product, Order, User } = context.models);
  ({ createApp } = await import('../../src/app.js'));
  ({ inventoryRepository } = await import('../../src/repositories/inventoryRepository.js'));
  server = createApp().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

afterEach(async () => {
  if (!context) return;
  if (createdOrders.size) await Order.deleteMany({ orderNumber: { $in: [...createdOrders] } });
  if (createdProducts.size) await Product.deleteMany({ _id: { $in: [...createdProducts] } });
  if (createdEmails.size) await User.deleteMany({ email: { $in: [...createdEmails] } });
  createdOrders.clear();
  createdProducts.clear();
  createdEmails.clear();
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (context) {
    await context.close();
  }
});

describe('MongoDB inventory and order integration', () => {
  it('persists product inventory and order state across database reconnection', async () => {
    const product = await createProduct('reconnect', { stock: 3 });
    const customer = await createCustomer('reconnect-customer');
    const created = await createOrder(productId(product), { token: customer.token, label: 'Reconnect' });
    assert.equal(created.status, 201);
    const orderNumber = created.payload.data.orderNumber;

    await assertProductState(product._id, { stock: 3, reserved: 1 });
    await context.close();
    await context.reconnect();

    const persistedProduct = await assertProductState(product._id, { stock: 3, reserved: 1 });
    const persistedOrder = await Order.findOne({ orderNumber }).lean();
    assert.equal(persistedOrder.orderNumber, orderNumber);
    assert.equal(persistedOrder.items[0].productId, productId(product));
    assert.ok(persistedOrder.inventoryReservedAt);
    assert.equal(persistedProduct.reserved, persistedOrder.items[0].quantity);
  });

  it('successfully reserves stock when an order is created', async () => {
    const product = await createProduct('reserve', { stock: 5 });
    const customer = await createCustomer('reserve-customer');
    const response = await createOrder(productId(product), {
      quantity: 2,
      token: customer.token,
      label: 'Reserve'
    });

    assert.equal(response.status, 201);
    assert.ok(response.payload.data.inventoryReservedAt);
    await assertProductState(product._id, { stock: 5, reserved: 2 });
  });

  it('releases reserved stock when an order is cancelled', async () => {
    const product = await createProduct('cancel', { stock: 4 });
    const customer = await createCustomer('cancel-customer');
    const created = await createOrder(productId(product), { quantity: 2, token: customer.token, label: 'Cancel' });
    assert.equal(created.status, 201);

    const cancelled = await request(`/orders/${created.payload.data.orderNumber}/cancel`, {
      method: 'POST',
      token: customer.token,
      body: { reason: 'changed_mind' }
    });
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.payload.data.status, 'cancelled');
    assert.ok(cancelled.payload.data.inventoryReleasedAt);
    await assertProductState(product._id, { stock: 4, reserved: 0 });
  });

  it('releases every product atomically for a multi-product cancellation', async () => {
    const first = await createProduct('multi-cancel-first', { stock: 4 });
    const second = await createProduct('multi-cancel-second', { stock: 5 });
    const customer = await createCustomer('multi-cancel-customer');
    const created = await createOrder(productId(first), {
      token: customer.token,
      label: 'Multi Cancel',
      items: [
        { productId: productId(first), quantity: 2 },
        { productId: productId(second), quantity: 3 }
      ]
    });
    assert.equal(created.status, 201);

    const cancelled = await request(`/orders/${created.payload.data.orderNumber}/cancel`, {
      method: 'POST',
      token: customer.token,
      body: { reason: 'wrong_products' }
    });

    assert.equal(cancelled.status, 200);
    await assertProductState(first._id, { stock: 4, reserved: 0 });
    await assertProductState(second._id, { stock: 5, reserved: 0 });
  });

  it('rolls back cancellation when one multi-product release fails', async () => {
    const first = await createProduct('multi-fail-first', { stock: 4 });
    const second = await createProduct('multi-fail-second', { stock: 5 });
    const customer = await createCustomer('multi-fail-customer');
    const created = await createOrder(productId(first), {
      token: customer.token,
      label: 'Multi Fail',
      items: [
        { productId: productId(first), quantity: 2 },
        { productId: productId(second), quantity: 3 }
      ]
    });
    assert.equal(created.status, 201);

    // Simulate a corrupted reservation before cancellation. The transaction
    // must not leave the order cancelled when the second release cannot run.
    await Product.updateOne({ _id: second._id }, { $set: { reserved: 0 } });
    const cancelled = await request(`/orders/${created.payload.data.orderNumber}/cancel`, {
      method: 'POST',
      token: customer.token,
      body: { reason: 'wrong_products' }
    });

    assert.equal(cancelled.status, 400);
    const persistedOrder = await Order.findOne({ orderNumber: created.payload.data.orderNumber }).lean();
    assert.equal(persistedOrder.status, 'placed');
    assert.equal(persistedOrder.inventoryReleasedAt, undefined);
    await assertProductState(first._id, { stock: 4, reserved: 2 });
    await assertProductState(second._id, { stock: 5, reserved: 0 });
  });

  it('preserves a new reservation while cancellation releases another order reservation', async () => {
    const product = await createProduct('cancel-reserve-race', { stock: 2 });
    const cancellingCustomer = await createCustomer('cancel-race-customer');
    const reservingCustomer = await createCustomer('reserve-race-customer');
    const created = await createOrder(productId(product), {
      token: cancellingCustomer.token,
      label: 'Cancel Race'
    });
    assert.equal(created.status, 201);

    const cancelRequest = request(`/orders/${created.payload.data.orderNumber}/cancel`, {
      method: 'POST',
      token: cancellingCustomer.token,
      body: { reason: 'changed_mind' }
    });
    const reserveRequest = createOrder(productId(product), {
      token: reservingCustomer.token,
      label: 'Reserve Race'
    });
    const [cancelled, reserved] = await Promise.all([cancelRequest, reserveRequest]);

    assert.equal(cancelled.status, 200);
    assert.equal(reserved.status, 201);
    createdOrders.add(reserved.payload.data.orderNumber);
    await assertProductState(product._id, { stock: 2, reserved: 1 });
  });

  it('allows only one concurrent order to reserve the final available unit', async () => {
    const product = await createProduct('final-unit', { stock: 1 });
    const customerA = await createCustomer('final-a');
    const customerB = await createCustomer('final-b');

    const responses = await Promise.all([
      createOrder(productId(product), { token: customerA.token, label: 'Final A' }),
      createOrder(productId(product), { token: customerB.token, label: 'Final B' })
    ]);
    const successes = responses.filter((response) => response.status === 201);
    const failures = responses.filter((response) => response.status !== 201);
    successes.forEach((response) => createdOrders.add(response.payload.data.orderNumber));

    assert.equal(successes.length, 1);
    assert.equal(failures.length, 1);
    await assertProductState(product._id, { stock: 1, reserved: 1 });
  });

  it('does not oversell when concurrent requests exceed available stock', async () => {
    const product = await createProduct('oversell', { stock: 3 });
    const customers = await Promise.all(
      ['oversell-a', 'oversell-b', 'oversell-c', 'oversell-d', 'oversell-e'].map(createCustomer)
    );
    const responses = await Promise.all(
      customers.map((customer, index) => createOrder(productId(product), {
        token: customer.token,
        label: `Oversell ${index}`
      }))
    );
    const successes = responses.filter((response) => response.status === 201);
    successes.forEach((response) => createdOrders.add(response.payload.data.orderNumber));

    assert.equal(successes.length, 3);
    assert.equal(responses.filter((response) => response.status !== 201).length, 2);
    await assertProductState(product._id, { stock: 3, reserved: 3 });
  });

  it('merges duplicate product lines into one reservation', async () => {
    const product = await createProduct('duplicate-lines', { stock: 6 });
    const customer = await createCustomer('duplicate-lines-customer');
    const response = await createOrder(productId(product), {
      token: customer.token,
      label: 'Duplicate Lines',
      items: [
        { productId: productId(product), quantity: 1 },
        { productId: productId(product), quantity: 2 }
      ]
    });

    assert.equal(response.status, 201);
    assert.equal(response.payload.data.items.length, 1);
    assert.equal(response.payload.data.items[0].quantity, 3);
    await assertProductState(product._id, { stock: 6, reserved: 3 });
  });

  it('rolls back earlier reservations when a later reservation fails', async () => {
    const first = await createProduct('rollback-first', { stock: 4 });
    const second = await createProduct('rollback-second', { stock: 1, reserved: 1 });

    await assert.rejects(
      inventoryRepository.reserve([
        { productId: productId(first), quantity: 2, name: first.name },
        { productId: productId(second), quantity: 1, name: second.name }
      ]),
      /Insufficient available stock/
    );
    await assertProductState(first._id, { stock: 4, reserved: 0 });
    await assertProductState(second._id, { stock: 1, reserved: 1 });
  });

  it('rejects repeated cancellation without changing stock a second time', async () => {
    const product = await createProduct('repeat-cancel', { stock: 2 });
    const customer = await createCustomer('repeat-cancel-customer');
    const created = await createOrder(productId(product), { token: customer.token, label: 'Repeat Cancel' });
    assert.equal(created.status, 201);

    const path = `/orders/${created.payload.data.orderNumber}/cancel`;
    const body = { reason: 'changed_mind' };
    const first = await request(path, { method: 'POST', token: customer.token, body });
    const afterFirst = await productState(product._id);
    const second = await request(path, { method: 'POST', token: customer.token, body });

    assert.equal(first.status, 200);
    assert.equal(second.status, 400);
    assert.equal((await productState(product._id)).reserved, afterFirst.reserved);
    assert.equal((await productState(product._id)).stock, afterFirst.stock);
  });

  it('does not corrupt stock during concurrent cancellation attempts', async () => {
    const product = await createProduct('concurrent-cancel', { stock: 2 });
    const customer = await createCustomer('concurrent-cancel-customer');
    const created = await createOrder(productId(product), { token: customer.token, label: 'Concurrent Cancel' });
    assert.equal(created.status, 201);

    const path = `/orders/${created.payload.data.orderNumber}/cancel`;
    const body = { reason: 'ordered_by_mistake' };
    const responses = await Promise.all([
      request(path, { method: 'POST', token: customer.token, body }),
      request(path, { method: 'POST', token: customer.token, body })
    ]);

    const successes = responses.filter((response) => response.status === 200);
    assert.equal(successes.length, 1);
    assert.equal(responses.filter((response) => response.status === 400).length, 1);
    await assertProductState(product._id, { stock: 2, reserved: 0 });
  });

  it('keeps quantities valid after failed order creation', async () => {
    const product = await createProduct('failed-order', { stock: 1, reserved: 1 });
    const customer = await createCustomer('failed-order-customer');
    const response = await createOrder(productId(product), { token: customer.token, label: 'Failed Order' });

    assert.equal(response.status, 400);
    assert.equal(await Order.countDocuments({ 'items.productId': productId(product) }), 0);
    await assertProductState(product._id, { stock: 1, reserved: 1 });
  });
});
