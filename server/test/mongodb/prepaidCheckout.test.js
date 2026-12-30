import assert from 'node:assert/strict';
import { after, afterEach, before, describe, it } from 'node:test';
import { randomUUID } from 'node:crypto';

process.env.NODE_ENV = 'test';
process.env.DB_MODE = 'mongodb';

let context;
let server;
let baseUrl;
let CheckoutIdempotency;
let Order;
let PaymentAttempt;
let Product;
let Promotion;
let User;
let createApp;
let createMongoIntegrationContext;

const createdOrderNumbers = new Set();
const createdPromotionCodes = new Set();
const createdCustomerIds = new Set();
const createdProductIds = new Set();
const createdEmails = new Set();

function unique(label) {
  return `prepaid-${label}-${Date.now()}-${randomUUID().slice(0, 8)}`;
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
      name: `Mongo Prepaid ${label}`,
      email,
      password: 'integration-password-123',
      phone: '000-000-0000'
    }
  });
  assert.equal(response.status, 201, response.text);
  createdCustomerIds.add(response.payload.data.user.id);
  return { token: response.payload.data.token, user: response.payload.data.user };
}

async function createAdminToken() {
  const response = await request('/auth/demo-login', {
    method: 'POST',
    body: { email: 'admin.demo@fasty.example' }
  });
  assert.equal(response.status, 200, response.text);
  return response.payload.data.demoToken;
}

async function createProduct(label, { stock = 10, priceGhs = 10 } = {}) {
  const slug = unique(label).toLowerCase();
  const product = await Product.create({
    slug,
    name: `Mongo Prepaid Product ${label}`,
    category: 'Integration Tests',
    unit: 'unit',
    priceGhs,
    stock,
    reserved: 0,
    sku: `SKU-${slug.slice(-12)}`,
    barcode: String(Math.floor(10000000 + Math.random() * 90000000)),
    isActive: true
  });
  createdProductIds.add(product._id.toString());
  return product;
}

async function createPromotion(adminToken, overrides = {}) {
  const code = overrides.code || `MP${randomUUID().slice(0, 8).toUpperCase()}`;
  createdPromotionCodes.add(code);
  const response = await request('/admin/promotions', {
    method: 'POST',
    token: adminToken,
    body: {
      title: 'Mongo prepaid promotion',
      discountType: 'fixed',
      value: 5,
      usageLimit: 10,
      isActive: true,
      startDate: '2020-01-01',
      endDate: '2099-01-01',
      ...overrides,
      code
    }
  });
  assert.equal(response.status, 201, response.text);
  return response.payload.data;
}

function prepaidBody(items, overrides = {}) {
  return {
    customerName: 'Mongo Prepaid Customer',
    customerPhone: '000-000-0000',
    fulfilmentMethod: 'pickup',
    paymentMethod: 'momo_mtn_simulated',
    items: items.map(({ product, quantity = 1 }) => ({
      productId: product._id.toString(),
      quantity
    })),
    ...overrides
  };
}

function checkout(token, body, idempotencyKey) {
  return request('/orders/prepaid', {
    method: 'POST',
    token,
    idempotencyKey,
    body
  });
}

before(async () => {
  ({ createMongoIntegrationContext } = await import('./helper.js'));
  context = await createMongoIntegrationContext();
  ({
    CheckoutIdempotency,
    Order,
    PaymentAttempt,
    Product,
    Promotion,
    User
  } = context.models);
  ({ createApp } = await import('../../src/app.js'));
  server = createApp().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

afterEach(async () => {
  if (!context) return;
  const orderNumbers = [...createdOrderNumbers];
  if (orderNumbers.length) {
    await PaymentAttempt.deleteMany({ orderNumber: { $in: orderNumbers } });
    await Order.deleteMany({ orderNumber: { $in: orderNumbers } });
  }
  const customerIds = [...createdCustomerIds];
  if (customerIds.length) {
    await CheckoutIdempotency.deleteMany({ customerId: { $in: customerIds } });
  }
  if (createdPromotionCodes.size) {
    await Promotion.deleteMany({ code: { $in: [...createdPromotionCodes] } });
  }
  if (createdProductIds.size) {
    await Product.deleteMany({ _id: { $in: [...createdProductIds] } });
  }
  if (createdEmails.size) {
    await User.deleteMany({ email: { $in: [...createdEmails] } });
  }
  createdOrderNumbers.clear();
  createdPromotionCodes.clear();
  createdCustomerIds.clear();
  createdProductIds.clear();
  createdEmails.clear();
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (context) await context.close();
});

describe('MongoDB POST /api/v1/orders/prepaid integration', () => {
  it('commits order, reservation, promotion usage and idempotency atomically and replays without side effects', async () => {
    assert.ok(context.indexes.verified.includes('checkout idempotency'));

    const customer = await createCustomer('commit');
    const other = await createCustomer('other');
    const adminToken = await createAdminToken();
    const product = await createProduct('commit', { stock: 5, priceGhs: 18.5 });
    const promotion = await createPromotion(adminToken, { value: 10, usageLimit: 5 });
    const body = prepaidBody([{ product, quantity: 2 }], { promoCode: promotion.code });
    const idempotencyKey = unique('key-001');

    const first = await checkout(customer.token, body, idempotencyKey);
    assert.equal(first.status, 201, first.text);
    const order = first.payload.data;
    createdOrderNumbers.add(order.orderNumber);

    assert.equal(order.status, 'payment_pending');
    assert.equal(order.stateVersion, 0);
    assert.equal(order.payment.status, 'simulated_pending');
    assert.equal(order.payment.reference, '');
    assert.equal(order.payment.currentAttemptId || '', '');
    assert.equal(order.inventoryReservation.state, 'reserved');
    assert.ok(order.inventoryReservation.reservedAt);
    assert.equal(order.discountGhs, 10);
    assert.equal(order.totalGhs, 27);

    const storedOrder = await Order.findOne({ orderNumber: order.orderNumber }).lean();
    assert.ok(storedOrder);
    assert.equal(storedOrder.status, 'payment_pending');
    assert.equal(storedOrder.inventoryReservation.state, 'reserved');
    assert.equal(storedOrder.inventoryReservation.reservedAt instanceof Date, true);

    const storedProduct = await Product.findById(product._id).lean();
    assert.equal(storedProduct.reserved, 2);

    const storedPromotion = await Promotion.findOne({ code: promotion.code }).lean();
    assert.equal(storedPromotion.usageCount, 1);

    const storedIdempotency = await CheckoutIdempotency.findOne({
      customerId: customer.user.id,
      idempotencyKey
    }).select('+requestPayloadHash').lean();
    assert.ok(storedIdempotency);
    assert.equal(storedIdempotency.orderNumber, order.orderNumber);
    assert.equal(storedIdempotency.requestHashVersion, 1);
    assert.match(storedIdempotency.requestPayloadHash, /^[a-f0-9]{64}$/);
    assert.equal(first.text.includes(storedIdempotency.requestPayloadHash), false);
    assert.equal(await PaymentAttempt.countDocuments({ orderNumber: order.orderNumber }), 0);

    const replay = await checkout(customer.token, body, idempotencyKey);
    assert.equal(replay.status, 200, replay.text);
    assert.equal(replay.payload.data.orderNumber, order.orderNumber);
    assert.equal((await Product.findById(product._id).lean()).reserved, 2);
    assert.equal((await Promotion.findOne({ code: promotion.code }).lean()).usageCount, 1);
    assert.equal(await Order.countDocuments({ orderNumber: order.orderNumber }), 1);
    assert.equal(await CheckoutIdempotency.countDocuments({
      customerId: customer.user.id,
      idempotencyKey
    }), 1);

    const mismatch = await checkout(
      customer.token,
      { ...body, notes: 'different request' },
      idempotencyKey
    );
    assert.equal(mismatch.status, 409, mismatch.text);
    assert.equal((await Product.findById(product._id).lean()).reserved, 2);
    assert.equal((await Promotion.findOne({ code: promotion.code }).lean()).usageCount, 1);

    const scoped = await checkout(other.token, body, idempotencyKey);
    assert.equal(scoped.status, 201, scoped.text);
    createdOrderNumbers.add(scoped.payload.data.orderNumber);
    assert.notEqual(scoped.payload.data.orderNumber, order.orderNumber);
    assert.equal(scoped.payload.data.customerId, other.user.id);
    assert.equal((await Product.findById(product._id).lean()).reserved, 4);
    assert.equal((await Promotion.findOne({ code: promotion.code }).lean()).usageCount, 2);
    assert.equal(await CheckoutIdempotency.countDocuments({
      idempotencyKey
    }), 2);
  });

  it('canonicalizes ID, slug and ObjectId aliases before merging and enforcing quantity 20', async () => {
    const customer = await createCustomer('canonical-success');
    const aliasCustomer = await createCustomer('canonical-alias-success');
    const adminToken = await createAdminToken();
    const product = await createProduct('canonical', { stock: 50, priceGhs: 10 });
    const promotion = await createPromotion(adminToken, { code: `CANON${randomUUID().slice(0, 6).toUpperCase()}`, usageLimit: 5, value: 5 });

    const sameId = await checkout(customer.token, prepaidBody([
      { product, quantity: 10 },
      { product, quantity: 10 }
    ], { promoCode: promotion.code }), unique('canonical-same-id'));
    assert.equal(sameId.status, 201, sameId.text);
    createdOrderNumbers.add(sameId.payload.data.orderNumber);
    assert.equal(sameId.payload.data.items.length, 1);
    assert.equal(sameId.payload.data.items[0].productId, product._id.toString());
    assert.equal(sameId.payload.data.items[0].quantity, 20);

    const aliasBody = prepaidBody([], { promoCode: promotion.code });
    aliasBody.items = [
      { productId: product._id.toString(), quantity: 10 },
      { productId: product.slug, quantity: 10 }
    ];
    const alias = await checkout(aliasCustomer.token, aliasBody, unique('canonical-objectid-slug'));
    assert.equal(alias.status, 201, alias.text);
    createdOrderNumbers.add(alias.payload.data.orderNumber);
    assert.equal(alias.payload.data.items.length, 1);
    assert.equal(alias.payload.data.items[0].productId, product._id.toString());
    assert.equal(alias.payload.data.items[0].quantity, 20);

    assert.equal((await Product.findById(product._id).lean()).reserved, 40);
    assert.equal((await Promotion.findOne({ code: promotion.code }).lean()).usageCount, 2);
  });

  it('rejects 21 combined canonical units with no MongoDB inventory or promotion changes', async () => {
    const customer = await createCustomer('canonical-reject');
    const adminToken = await createAdminToken();
    const product = await createProduct('canonical-reject', { stock: 50, priceGhs: 10 });
    const promotion = await createPromotion(adminToken, { code: `CANONX${randomUUID().slice(0, 6).toUpperCase()}`, usageLimit: 5, value: 5 });

    for (const [label, items] of [
      ['same-id', [
        { productId: product._id.toString(), quantity: 10 },
        { productId: product._id.toString(), quantity: 11 }
      ]],
      ['objectid-slug', [
        { productId: product._id.toString(), quantity: 10 },
        { productId: product.slug, quantity: 11 }
      ]]
    ]) {
      const body = prepaidBody([], { promoCode: promotion.code });
      body.items = items;
      const result = await checkout(customer.token, body, unique(`canonical-reject-${label}`));
      assert.equal(result.status, 400, result.text);
      assert.match(result.payload.error.message, /Maximum 20 units/i);
      assert.equal((await Product.findById(product._id).lean()).reserved, 0);
      assert.equal((await Promotion.findOne({ code: promotion.code }).lean()).usageCount, 0);
      assert.equal(await Order.countDocuments({ customerId: customer.user.id }), 0);
      assert.equal(await CheckoutIdempotency.countDocuments({ customerId: customer.user.id }), 0);
    }
  });

  it('enforces stock and promotion usage limits atomically under competing checkouts', async () => {
    const customerA = await createCustomer('compete-a');
    const customerB = await createCustomer('compete-b');
    const adminToken = await createAdminToken();
    const product = await createProduct('compete', { stock: 1 });
    const promotion = await createPromotion(adminToken, { value: 5, usageLimit: 1 });
    const keyA = unique('compete-key-a');
    const keyB = unique('compete-key-b');

    const results = await Promise.all([
      checkout(
        customerA.token,
        prepaidBody([{ product, quantity: 1 }], { promoCode: promotion.code }),
        keyA
      ),
      checkout(
        customerB.token,
        prepaidBody([{ product, quantity: 1 }], { promoCode: promotion.code }),
        keyB
      )
    ]);

    for (const result of results) {
      if (result.status === 201) createdOrderNumbers.add(result.payload.data.orderNumber);
    }
    assert.deepEqual(results.map((result) => result.status).sort(), [201, 400]);
    assert.equal((await Product.findById(product._id).lean()).reserved, 1);
    assert.equal((await Promotion.findOne({ code: promotion.code }).lean()).usageCount, 1);
    assert.equal(await Order.countDocuments({
      orderNumber: { $in: [...createdOrderNumbers] }
    }), 1);
    assert.equal(await CheckoutIdempotency.countDocuments({
      customerId: { $in: [customerA.user.id, customerB.user.id] }
    }), 1);
  });

  it('preserves guest COD legacy checkout and blocks new payment attempts on paid legacy orders', async () => {
    const product = await createProduct('legacy', { stock: 3, priceGhs: 12 });
    const guest = await request('/orders', {
      method: 'POST',
      body: prepaidBody([{ product, quantity: 2 }], {
        paymentMethod: 'cash_on_delivery_simulated'
      })
    });
    assert.equal(guest.status, 201, guest.text);
    createdOrderNumbers.add(guest.payload.data.orderNumber);
    assert.equal(guest.payload.data.status, 'placed');
    assert.equal(guest.payload.data.payment.status, 'simulated_pending');
    assert.match(guest.payload.data.payment.reference, /^SIM-[A-F0-9]{8}$/);
    assert.equal(guest.payload.data.inventoryReservation.state, 'reserved');
    assert.equal((await Product.findById(product._id).lean()).reserved, 2);
    assert.equal(await CheckoutIdempotency.countDocuments({
      orderNumber: guest.payload.data.orderNumber
    }), 0);

    const customer = await createCustomer('legacy-paid');
    const paidOrderResponse = await request('/orders', {
      method: 'POST',
      token: customer.token,
      body: prepaidBody([{ product, quantity: 1 }])
    });
    assert.equal(paidOrderResponse.status, 201, paidOrderResponse.text);
    createdOrderNumbers.add(paidOrderResponse.payload.data.orderNumber);
    assert.equal(paidOrderResponse.payload.data.payment.status, 'simulated_paid');

    const blocked = await request(
      `/orders/${paidOrderResponse.payload.data.orderNumber}/payment`,
      {
        method: 'POST',
        token: customer.token,
        idempotencyKey: unique('legacy-paid-guard'),
        body: { outcome: 'success' }
      }
    );
    assert.equal(blocked.status, 409, blocked.text);
    assert.match(blocked.payload.error.message, /already been paid/i);
    assert.equal(await PaymentAttempt.countDocuments({
      orderNumber: paidOrderResponse.payload.data.orderNumber
    }), 0);
  });
});
