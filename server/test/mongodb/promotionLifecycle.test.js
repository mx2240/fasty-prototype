import assert from 'node:assert/strict';
import { after, afterEach, before, describe, it } from 'node:test';
import { randomUUID } from 'node:crypto';

process.env.NODE_ENV = 'test';
process.env.DB_MODE = 'mongodb';

let context;
let server;
let baseUrl;
let Order;
let PaymentAttempt;
let Product;
let Promotion;
let CheckoutIdempotency;
let User;
let WarehouseActivity;
let createApp;
let createMongoIntegrationContext;

const createdOrderNumbers = new Set();
const createdPromotionCodes = new Set();
const createdCustomerIds = new Set();
const createdProductIds = new Set();
const createdEmails = new Set();

function unique(label) {
  return `promo-lifecycle-${label}-${Date.now()}-${randomUUID().slice(0, 8)}`;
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
  let payload = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }
  return { status: response.status, payload, text };
}

async function createCustomer(label) {
  const email = `${unique(label).toLowerCase()}@example.test`;
  createdEmails.add(email);
  const response = await request('/auth/register', {
    method: 'POST',
    body: {
      name: `Mongo Lifecycle ${label}`,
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
    name: `Mongo Lifecycle Product ${label}`,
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
  const code = overrides.code || `LC${randomUUID().slice(0, 8).toUpperCase()}`;
  createdPromotionCodes.add(code);
  const response = await request('/admin/promotions', {
    method: 'POST',
    token: adminToken,
    body: {
      title: 'Mongo lifecycle promotion',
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
    customerName: 'Mongo Lifecycle Customer',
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

const requestCancellation = (customerToken, orderNumber) =>
  request(`/orders/${orderNumber}/cancel`, {
    method: 'POST',
    token: customerToken,
    body: { reason: 'changed_mind', note: 'Stage 3.4C lifecycle check' }
  });

const decideCancellation = (adminToken, orderNumber, decision, note) =>
  request(`/admin/orders/${orderNumber}/cancellation`, {
    method: 'POST',
    token: adminToken,
    body: { decision, note }
  });

const storedOrder = (orderNumber) => Order.findOne({ orderNumber }).lean();
const storedUsage = async (code) => {
  const promotion = await Promotion.findOne({ code }).lean();
  return promotion ? promotion.usageCount : null;
};
const storedReserved = async (productId) => {
  const product = await Product.findById(productId).lean();
  return product.reserved;
};

async function placePromotionOrder({ customer, promotion, product, key }) {
  const result = await checkout(
    customer.token,
    prepaidBody([{ product, quantity: 1 }], { promoCode: promotion.code }),
    key
  );
  assert.equal(result.status, 201, result.text);
  createdOrderNumbers.add(result.payload.data.orderNumber);
  return result.payload.data.orderNumber;
}

before(async () => {
  ({ createMongoIntegrationContext } = await import('./helper.js'));
  context = await createMongoIntegrationContext();
  ({ Order, PaymentAttempt, Product, Promotion, CheckoutIdempotency, User } = context.models);
  ({ WarehouseActivity } = await import('../../src/models/WarehouseActivity.js'));
  ({ createApp } = await import('../../src/app.js'));
  server = createApp().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (context) await context.close();
});

afterEach(async () => {
  if (!context) return;
  const orderNumbers = [...createdOrderNumbers];
  if (orderNumbers.length) {
    await WarehouseActivity.deleteMany({ orderNumber: { $in: orderNumbers } });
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

describe('MongoDB promotion usage lifecycle (Stage 3.4C)', () => {
  it('decrements promotion usage exactly once on approved cancellation and releases inventory once', async () => {
    const admin = await createAdminToken();
    const customer = await createCustomer('approve');
    const product = await createProduct('approve');
    const promotion = await createPromotion(admin);

    const orderNumber = await placePromotionOrder({
      customer, promotion, product, key: unique('approve-key')
    });
    assert.equal(await storedUsage(promotion.code), 1);
    assert.equal(await storedReserved(product._id), 1);

    const requested = await requestCancellation(customer.token, orderNumber);
    assert.equal(requested.status, 200, requested.text);
    assert.equal(await storedUsage(promotion.code), 1);

    const approved = await decideCancellation(admin, orderNumber, 'approve', 'Approved once');
    assert.equal(approved.status, 200, approved.text);

    assert.equal(await storedUsage(promotion.code), 0);
    const stored = await storedOrder(orderNumber);
    assert.equal(stored.status, 'cancelled');
    assert.equal(stored.cancellation.status, 'approved');
    assert.equal(stored.inventoryReservation.state, 'released');
    assert.ok(stored.inventoryReleasedAt);
    assert.equal(await storedReserved(product._id), 0);
    assert.equal(
      await WarehouseActivity.countDocuments({ orderNumber, type: 'cancellation_approved' }),
      1
    );
  });

  it('keeps promotion usage unchanged when a cancellation request is rejected', async () => {
    const admin = await createAdminToken();
    const customer = await createCustomer('reject');
    const product = await createProduct('reject');
    const promotion = await createPromotion(admin);

    const orderNumber = await placePromotionOrder({
      customer, promotion, product, key: unique('reject-key')
    });
    const priorStatus = (await storedOrder(orderNumber)).status;
    assert.equal(await storedUsage(promotion.code), 1);
    assert.equal(await storedReserved(product._id), 1);

    const requested = await requestCancellation(customer.token, orderNumber);
    assert.equal(requested.status, 200, requested.text);
    assert.equal(await storedUsage(promotion.code), 1);

    const rejected = await decideCancellation(admin, orderNumber, 'reject', 'Keep the order');
    assert.equal(rejected.status, 200, rejected.text);

    assert.equal(await storedUsage(promotion.code), 1);
    const stored = await storedOrder(orderNumber);
    assert.equal(stored.status, priorStatus);
    assert.equal(stored.cancellation.status, 'rejected');
    assert.equal(stored.inventoryReservation.state, 'reserved');
    assert.equal(await storedReserved(product._id), 1);
  });

  it('decrements promotion usage exactly once when concurrent duplicate approvals race', async () => {
    const admin = await createAdminToken();
    const customer = await createCustomer('race');
    const product = await createProduct('race');
    const promotion = await createPromotion(admin);

    const orderNumber = await placePromotionOrder({
      customer, promotion, product, key: unique('race-key')
    });
    assert.equal(await storedUsage(promotion.code), 1);
    assert.equal(await storedReserved(product._id), 1);

    const requested = await requestCancellation(customer.token, orderNumber);
    assert.equal(requested.status, 200, requested.text);
    assert.equal(await storedUsage(promotion.code), 1);

    const decisions = await Promise.all([
      decideCancellation(admin, orderNumber, 'approve', 'Approved once'),
      decideCancellation(admin, orderNumber, 'approve', 'Duplicate approval')
    ]);
    assert.equal(decisions.filter((item) => item.status === 200).length, 1, decisions.map((item) => item.status).join(','));
    assert.equal(decisions.filter((item) => [400, 409].includes(item.status)).length, 1, decisions.map((item) => item.status).join(','));

    assert.equal(await storedUsage(promotion.code), 0);
    const stored = await storedOrder(orderNumber);
    assert.equal(stored.status, 'cancelled');
    assert.equal(stored.cancellation.status, 'approved');
    assert.equal(stored.inventoryReservation.state, 'released');
    assert.equal(await storedReserved(product._id), 0);
    assert.equal(
      await WarehouseActivity.countDocuments({ orderNumber, type: 'cancellation_approved' }),
      1
    );
  });

  it('retains the checkout promotion increment after a definitive payment failure', async () => {
    const customer = await createCustomer('payment');
    const product = await createProduct('payment');
    const promotion = await createPromotion(await createAdminToken());

    const orderNumber = await placePromotionOrder({
      customer, promotion, product, key: unique('payment-key')
    });
    assert.equal(await storedUsage(promotion.code), 1);
    assert.equal(await storedReserved(product._id), 1);

    const failed = await request(`/orders/${orderNumber}/payment`, {
      method: 'POST',
      token: customer.token,
      idempotencyKey: unique('payment-fail-key'),
      body: { outcome: 'failure', paymentMethod: 'momo_mtn_simulated' }
    });
    assert.equal(failed.status, 200, failed.text);
    assert.equal(failed.payload.data.status, 'simulated_failed');

    const stored = await storedOrder(orderNumber);
    assert.equal(stored.status, 'payment_failed');
    assert.equal(stored.payment.status, 'simulated_failed');
    assert.equal(stored.inventoryReservation.state, 'released');
    assert.equal(await storedReserved(product._id), 0);
    assert.equal(await storedUsage(promotion.code), 1);
  });

  it('floors promotion usage at zero instead of decrementing below it', async () => {
    const admin = await createAdminToken();
    const customer = await createCustomer('floor');
    const product = await createProduct('floor');
    const promotion = await createPromotion(admin);

    const orderNumber = await placePromotionOrder({
      customer, promotion, product, key: unique('floor-key')
    });
    assert.equal(await storedUsage(promotion.code), 1);

    await Promotion.updateOne({ code: promotion.code }, { $set: { usageCount: 0 } });

    const requested = await requestCancellation(customer.token, orderNumber);
    assert.equal(requested.status, 200, requested.text);
    const approved = await decideCancellation(admin, orderNumber, 'approve', 'Floor check');
    assert.equal(approved.status, 200, approved.text);

    assert.equal(await storedUsage(promotion.code), 0);
    const stored = await storedOrder(orderNumber);
    assert.equal(stored.status, 'cancelled');
    assert.equal(await storedReserved(product._id), 0);
  });

  it('normalizes a legacy negative counter to zero on approval', async () => {
    const admin = await createAdminToken();
    const customer = await createCustomer('negative');
    const product = await createProduct('negative');
    const promotion = await createPromotion(admin);

    const orderNumber = await placePromotionOrder({
      customer, promotion, product, key: unique('negative-key')
    });
    assert.equal(await storedUsage(promotion.code), 1);

    await Promotion.updateOne({ code: promotion.code }, { $set: { usageCount: -5 } });

    const requested = await requestCancellation(customer.token, orderNumber);
    assert.equal(requested.status, 200, requested.text);
    const approved = await decideCancellation(admin, orderNumber, 'approve', 'Normalize legacy counter');
    assert.equal(approved.status, 200, approved.text);

    assert.equal(await storedUsage(promotion.code), 0);
    const stored = await storedOrder(orderNumber);
    assert.equal(stored.status, 'cancelled');
  });

  it('fails closed when the order promotion reference is not a valid ObjectId', async () => {
    const admin = await createAdminToken();
    const customer = await createCustomer('legacy-ref');
    const product = await createProduct('legacy-ref');
    const promotion = await createPromotion(admin);

    const orderNumber = await placePromotionOrder({
      customer, promotion, product, key: unique('legacy-ref-key')
    });
    assert.equal(await storedUsage(promotion.code), 1);
    assert.equal(await storedReserved(product._id), 1);

    const requested = await requestCancellation(customer.token, orderNumber);
    assert.equal(requested.status, 200, requested.text);

    await Order.updateOne(
      { orderNumber },
      { $set: { 'promotion.promotionId': 'legacy-promotion-ref' } }
    );

    const approved = await decideCancellation(admin, orderNumber, 'approve', 'Legacy reference');
    assert.equal(approved.status, 400, approved.text);
    assert.match(approved.payload.error.message, /Unable to decrement promotion usage/);

    assert.equal(await storedUsage(promotion.code), 1);
    const stored = await storedOrder(orderNumber);
    assert.equal(stored.status, 'cancellation_requested');
    assert.equal(stored.cancellation.status, 'pending');
    assert.equal(stored.inventoryReservation.state, 'reserved');
    assert.equal(await storedReserved(product._id), 1);
    assert.equal(
      await WarehouseActivity.countDocuments({ orderNumber, type: 'cancellation_approved' }),
      0
    );
  });
});
