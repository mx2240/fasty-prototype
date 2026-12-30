import assert from 'node:assert/strict';
import { after, before, afterEach, describe, it } from 'node:test';
import { randomUUID } from 'node:crypto';

process.env.NODE_ENV = 'test';
process.env.DB_MODE = 'mongodb';

let context;
let server;
let baseUrl;
let Order;
let Product;
let User;
let PaymentAttempt;
let createApp;

const createdOrderNumbers = new Set();
const createdProductIds = new Set();
const createdEmails = new Set();

function unique(label) {
  return `payapi-${label}-${Date.now()}-${randomUUID().slice(0, 8)}`;
}

async function request(path, { method = 'GET', body, token, idempotencyKey } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers['x-auth-token'] = token;
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  const response = await fetch(`${baseUrl}/api/v1${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await response.text();
  return { status: response.status, payload: JSON.parse(text), text };
}

async function createCustomer(label) {
  const email = `${unique(label).toLowerCase()}@example.test`;
  createdEmails.add(email);
  const response = await request('/auth/register', {
    method: 'POST',
    body: {
      name: `Mongo Payment ${label}`,
      email,
      password: 'integration-password-123',
      phone: '000-000-0000'
    }
  });
  assert.equal(response.status, 201);
  return { token: response.payload.data.token, user: response.payload.data.user };
}

async function createProduct(label, { stock = 20 } = {}) {
  const slug = unique(label).toLowerCase();
  const product = await Product.create({
    slug,
    name: `Mongo Payment Product ${label}`,
    category: 'Integration Tests',
    unit: 'unit',
    priceGhs: 10,
    stock,
    reserved: 0,
    sku: `SKU-${slug.slice(-12)}`,
    barcode: String(Math.floor(10000000 + Math.random() * 90000000)),
    isActive: true
  });
  createdProductIds.add(product._id.toString());
  return product;
}

async function createOrder(token, items, { paymentMethod = 'cash_on_delivery_simulated' } = {}) {
  const response = await request('/orders', {
    method: 'POST',
    token,
    body: {
      customerName: 'Mongo Payment Customer',
      customerPhone: '000-000-0000',
      fulfilmentMethod: 'pickup',
      paymentMethod,
      items: items.map(({ product, quantity = 1 }) => ({
        productId: product._id.toString(),
        quantity
      }))
    }
  });
  assert.equal(response.status, 201, response.text);
  createdOrderNumbers.add(response.payload.data.orderNumber);
  return response.payload.data;
}

function pay(orderNumber, { token, body = { outcome: 'success' }, idempotencyKey } = {}) {
  return request(`/orders/${orderNumber}/payment`, {
    method: 'POST',
    token,
    body,
    idempotencyKey
  });
}

before(async () => {
  const { createMongoIntegrationContext } = await import('./helper.js');
  context = await createMongoIntegrationContext();
  ({ Order, Product, User, PaymentAttempt } = context.models);
  ({ createApp } = await import('../../src/app.js'));
  server = createApp().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

afterEach(async () => {
  if (!context) return;
  if (createdOrderNumbers.size) {
    const orderNumbers = [...createdOrderNumbers];
    await PaymentAttempt.deleteMany({ orderNumber: { $in: orderNumbers } });
    await Order.deleteMany({ orderNumber: { $in: orderNumbers } });
  }
  if (createdProductIds.size) await Product.deleteMany({ _id: { $in: [...createdProductIds] } });
  if (createdEmails.size) await User.deleteMany({ email: { $in: [...createdEmails] } });
  createdOrderNumbers.clear();
  createdProductIds.clear();
  createdEmails.clear();
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (context) await context.close();
});

describe('MongoDB POST /api/v1/orders/:orderNumber/payment integration', () => {
  it('persists durable idempotency and projects order.payment without exposing hashes', async () => {
    assert.ok(context.indexes.verified.includes('payment attempt idempotency'));
    assert.ok(context.indexes.verified.includes('payment reference'));
    assert.ok(context.indexes.verified.includes('current payment attempt per order'));

    const customer = await createCustomer('idempotency');
    const item = await createProduct('idempotency');
    const order = await createOrder(customer.token, [{ product: item, quantity: 2 }]);

    const first = await pay(order.orderNumber, {
      token: customer.token,
      body: { outcome: 'success', paymentMethod: 'cash_on_delivery_simulated', expectedStateVersion: 0 },
      idempotencyKey: 'mongo-pay-idem-001'
    });
    assert.equal(first.status, 200, first.text);
    assert.equal(first.payload.data.status, 'simulated_paid');
    assert.equal(first.payload.data.simulated, true);

    const persistedAttempt = await PaymentAttempt.findOne({ attemptId: first.payload.data.currentAttemptId })
      .select('+requestPayloadHash')
      .lean();
    assert.ok(persistedAttempt);
    assert.match(persistedAttempt.requestPayloadHash, /^[a-f0-9]{64}$/);
    assert.equal(first.text.includes(persistedAttempt.requestPayloadHash), false);
    assert.equal('requestPayloadHash' in first.payload.data, false);

    const replay = await pay(order.orderNumber, {
      token: customer.token,
      body: { outcome: 'success', paymentMethod: 'cash_on_delivery_simulated', expectedStateVersion: 0 },
      idempotencyKey: 'mongo-pay-idem-001'
    });
    assert.equal(replay.status, 200);
    assert.equal(replay.payload.message, 'The payment request was already processed.');
    assert.equal(replay.payload.data.reference, first.payload.data.reference);
    assert.equal(replay.payload.data.currentAttemptId, first.payload.data.currentAttemptId);

    const mismatch = await pay(order.orderNumber, {
      token: customer.token,
      body: { outcome: 'failure' },
      idempotencyKey: 'mongo-pay-idem-001'
    });
    assert.equal(mismatch.status, 409);

    const mongoOrder = await Order.findOne({ orderNumber: order.orderNumber }).lean();
    assert.equal(mongoOrder.status, 'confirmed');
    assert.equal(mongoOrder.stateVersion, 1);
    assert.equal(mongoOrder.payment.status, 'simulated_paid');
    assert.equal(mongoOrder.payment.reference, first.payload.data.reference);
    assert.equal(await PaymentAttempt.countDocuments({ orderNumber: order.orderNumber }), 1);
    assert.equal(await PaymentAttempt.countDocuments({ orderNumber: order.orderNumber, isCurrent: true }), 1);

    const statusView = await request(`/orders/${order.orderNumber}/payment`, { token: customer.token });
    assert.equal(statusView.status, 200);
    assert.equal(statusView.payload.data.reference, first.payload.data.reference);
  });

  it('commits payment failure and inventory release atomically without double release', async () => {
    const customer = await createCustomer('failure');
    const item = await createProduct('failure');
    const order = await createOrder(customer.token, [{ product: item, quantity: 3 }]);
    assert.equal((await Product.findById(item._id).lean()).reserved, 3);

    const failed = await pay(order.orderNumber, {
      token: customer.token,
      body: { outcome: 'failure' },
      idempotencyKey: 'mongo-fail-key-001'
    });
    assert.equal(failed.status, 200, failed.text);
    assert.equal(failed.payload.data.status, 'simulated_failed');

    const mongoOrder = await Order.findOne({ orderNumber: order.orderNumber }).lean();
    assert.equal(mongoOrder.status, 'payment_failed');
    assert.ok(mongoOrder.inventoryReleasedAt);
    assert.equal(mongoOrder.inventoryReservation?.state, 'released');
    assert.equal(mongoOrder.payment.status, 'simulated_failed');
    assert.equal((await Product.findById(item._id).lean()).reserved, 0);

    const attemptDoc = await PaymentAttempt.findOne({ attemptId: mongoOrder.payment.currentAttemptId }).lean();
    assert.equal(attemptDoc.status, 'simulated_failed');
    assert.ok(attemptDoc.failureReason);

    const replay = await pay(order.orderNumber, {
      token: customer.token,
      body: { outcome: 'failure' },
      idempotencyKey: 'mongo-fail-key-001'
    });
    assert.equal(replay.status, 200);
    assert.equal(replay.payload.data.status, 'simulated_failed');
    assert.equal((await pay(order.orderNumber, {
      token: customer.token,
      body: { outcome: 'success' },
      idempotencyKey: 'mongo-fail-key-002'
    })).status, 409);
    assert.equal((await Product.findById(item._id).lean()).reserved, 0);
  });

  it('rolls back partial inventory release and attempt/order updates in a failed transaction', async () => {
    const customer = await createCustomer('rollback');
    const firstProduct = await createProduct('rollback-one');
    const secondProduct = await createProduct('rollback-two');
    const order = await createOrder(customer.token, [
      { product: firstProduct, quantity: 1 },
      { product: secondProduct, quantity: 2 }
    ]);
    assert.equal((await Product.findById(firstProduct._id).lean()).reserved, 1);
    assert.equal((await Product.findById(secondProduct._id).lean()).reserved, 2);

    // Simulate a reservation deficit on the second line so releasing line one
    // succeeds before line two fails inside the MongoDB transaction.
    await Product.updateOne({ _id: secondProduct._id }, { $set: { reserved: 0 } });

    const result = await pay(order.orderNumber, {
      token: customer.token,
      body: { outcome: 'failure' },
      idempotencyKey: 'mongo-rollback-key'
    });
    assert.equal(result.status, 409, result.text);
    assert.equal(result.payload.success, false);
    assert.equal(result.text.includes('Insufficient'), false);

    // Line one's decrement must have rolled back, and neither order nor attempt
    // may show a failed terminal transition.
    assert.equal((await Product.findById(firstProduct._id).lean()).reserved, 1);
    assert.equal((await Product.findById(secondProduct._id).lean()).reserved, 0);
    const mongoOrder = await Order.findOne({ orderNumber: order.orderNumber }).lean();
    assert.equal(mongoOrder.status, 'placed');
    assert.equal(mongoOrder.payment.status, 'simulated_pending');
    assert.equal(mongoOrder.inventoryReleasedAt, undefined);
    assert.equal(mongoOrder.stateVersion, 0);
    const attempts = await PaymentAttempt.find({ orderNumber: order.orderNumber }).lean();
    assert.equal(attempts.length, 1);
    assert.equal(attempts[0].status, 'simulated_pending');
    assert.equal(attempts[0].completedAt, undefined);
  });

  it('enforces ownership, cancellation-pending, and version guards in MongoDB', async () => {
    const owner = await createCustomer('guard-owner');
    const stranger = await createCustomer('guard-stranger');
    const item = await createProduct('guards');
    const order = await createOrder(owner.token, [{ product: item }]);

    assert.equal((await pay(order.orderNumber, {
      token: stranger.token,
      body: { outcome: 'success' },
      idempotencyKey: 'mongo-stranger-key'
    })).status, 403);
    assert.equal(await PaymentAttempt.countDocuments({ orderNumber: order.orderNumber }), 0);

    assert.equal((await pay(order.orderNumber, {
      token: owner.token,
      body: { outcome: 'success', expectedStateVersion: 9 },
      idempotencyKey: 'mongo-stale-key-01'
    })).status, 409);
    assert.equal(await PaymentAttempt.countDocuments({ orderNumber: order.orderNumber }), 0);

    const cancel = await request(`/orders/${order.orderNumber}/cancel`, {
      method: 'POST',
      token: owner.token,
      body: { reason: 'changed_mind' }
    });
    assert.equal(cancel.status, 200);
    assert.equal((await pay(order.orderNumber, {
      token: owner.token,
      body: { outcome: 'failure' },
      idempotencyKey: 'mongo-cancel-pay-key'
    })).status, 409);
    const mongoOrder = await Order.findOne({ orderNumber: order.orderNumber }).lean();
    assert.equal(mongoOrder.status, 'cancellation_requested');
    assert.equal(mongoOrder.cancellation.status, 'pending');
    assert.equal((await Product.findById(item._id).lean()).reserved, 1);
  });

  it('enforces unique current attempt and idempotency under concurrent API requests', async () => {
    const customer = await createCustomer('concurrency');
    const item = await createProduct('concurrency', { stock: 50 });
    const order = await createOrder(customer.token, [{ product: item, quantity: 2 }]);

    const identical = await Promise.all(
      Array.from({ length: 4 }, () => pay(order.orderNumber, {
        token: customer.token,
        body: { outcome: 'success' },
        idempotencyKey: 'mongo-concurrent-same'
      }))
    );
    assert.deepEqual(identical.map((entry) => entry.status), [200, 200, 200, 200]);
    assert.equal(new Set(identical.map((entry) => entry.payload.data.reference)).size, 1);
    assert.equal(await PaymentAttempt.countDocuments({ orderNumber: order.orderNumber }), 1);
    assert.equal(await PaymentAttempt.countDocuments({ orderNumber: order.orderNumber, isCurrent: true }), 1);

    const competingOrder = await createOrder(customer.token, [{ product: item, quantity: 1 }]);
    const competing = await Promise.all(
      Array.from({ length: 4 }, (_, index) => pay(competingOrder.orderNumber, {
        token: customer.token,
        body: { outcome: 'success' },
        idempotencyKey: `mongo-compete-key-${index}`
      }))
    );
    assert.deepEqual(competing.map((entry) => entry.status).sort(), [200, 409, 409, 409]);
    for (const entry of competing.filter((item) => item.status === 409)) {
      assert.equal(entry.text.includes('dup key'), false);
      assert.equal(entry.text.includes('index:'), false);
      assert.equal(entry.payload.error.stack, undefined);
    }
    assert.equal(await PaymentAttempt.countDocuments({ orderNumber: competingOrder.orderNumber, isCurrent: true }), 1);
    assert.equal(await PaymentAttempt.countDocuments({ orderNumber: competingOrder.orderNumber, status: 'simulated_paid' }), 1);
    assert.equal((await Order.findOne({ orderNumber: competingOrder.orderNumber }).lean()).stateVersion, 1);
  });
});
