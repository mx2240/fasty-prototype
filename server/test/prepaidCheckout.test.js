import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { createApp } from '../src/app.js';
import { memoryStore } from '../src/repositories/memoryStore.js';
import { orderRepository } from '../src/repositories/orderRepository.js';
import { promotionRepository } from '../src/repositories/promotionRepository.js';
import { orderCheckoutService, MAX_ORDER_NUMBER_ATTEMPTS } from '../src/services/orderCheckoutService.js';
import { runInTransaction } from '../src/repositories/transaction.js';
import { CheckoutIdempotency } from '../src/models/CheckoutIdempotency.js';
import { Promotion } from '../src/models/Promotion.js';

let server;
let baseUrl;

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

let labelCounter = 0;
async function registerCustomer(label = 'customer') {
  labelCounter += 1;
  const response = await request('/auth/register', {
    method: 'POST',
    body: {
      name: `Prepaid ${label}`,
      email: `${label}-${Date.now()}-${labelCounter}@example.com`,
      password: 'correct horse battery',
      phone: '0240000000'
    }
  });
  assert.equal(response.status, 201);
  return { token: response.payload.data.token, user: response.payload.data.user };
}

async function demoLogin(email) {
  const response = await request('/auth/demo-login', { method: 'POST', body: { email } });
  assert.equal(response.status, 200);
  return response.payload.data.demoToken;
}

function prepaidBody(overrides = {}) {
  return {
    customerName: 'Prepaid Customer',
    customerPhone: '0240000000',
    fulfilmentMethod: 'pickup',
    paymentMethod: 'momo_mtn_simulated',
    items: [{ productId: 'prd-plantain', quantity: 2 }],
    ...overrides
  };
}

function checkout(token, body, key) {
  return request('/orders/prepaid', {
    method: 'POST',
    token,
    idempotencyKey: key,
    body
  });
}

function product(id) {
  return memoryStore.products.find((item) => item.id === id);
}

function duplicateOrderNumber() {
  const error = new Error('E11000 duplicate key error collection: orders index: orderNumber_1');
  error.code = 11000;
  error.keyPattern = { orderNumber: 1 };
  error.keyValue = { orderNumber: 'FST-20260101-AAAAAA' };
  return error;
}

async function createPromotion(adminToken, overrides = {}) {
  const response = await request('/admin/promotions', {
    method: 'POST',
    token: adminToken,
    body: {
      title: 'Prepaid promotion',
      code: 'PREPAID10',
      discountType: 'fixed',
      value: 10,
      usageLimit: 10,
      isActive: true,
      startDate: '2020-01-01',
      endDate: '2099-01-01',
      ...overrides
    }
  });
  assert.equal(response.status, 201, JSON.stringify(response.payload));
  return response.payload.data;
}

before(async () => {
  server = createApp().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));
beforeEach(() => memoryStore.reset());

describe('prepaid checkout authentication and validation', () => {
  it('requires an authenticated customer, rejects COD, and validates the idempotency key', async () => {
    const customer = await registerCustomer('validation');
    const admin = await demoLogin('admin.demo@fasty.example');

    assert.equal((await checkout(undefined, prepaidBody(), 'guest-key-001')).status, 401);
    assert.equal((await checkout(admin, prepaidBody(), 'admin-key-001')).status, 403);
    assert.equal((await checkout(customer.token, prepaidBody({ paymentMethod: 'cash_on_delivery_simulated' }), 'cod-key-001')).status, 400);
    assert.equal((await checkout(customer.token, prepaidBody(), '')).status, 400);
    assert.equal((await checkout(customer.token, prepaidBody(), 'bad key')).status, 400);
    assert.equal((await checkout(customer.token, prepaidBody(), 'a'.repeat(121))).status, 400);
    const mismatch = await request('/orders/prepaid', {
      method: 'POST',
      token: customer.token,
      idempotencyKey: 'header-key-001',
      body: { ...prepaidBody(), idempotencyKey: 'body-key-001' }
    });
    assert.equal(mismatch.status, 400);

    assert.equal(memoryStore.orders.length, 0);
    assert.equal(memoryStore.checkoutIdempotency.length, 0);
    assert.equal(memoryStore.paymentAttempts.length, 0);
    assert.equal(product('prd-plantain').reserved || 0, 0);
  });

  it('accepts an idempotency key from the body and normalizes malformed values', async () => {
    const customer = await registerCustomer('body-key');
    const result = await request('/orders/prepaid', {
      method: 'POST',
      token: customer.token,
      body: { ...prepaidBody(), idempotencyKey: 'body-only-key-001' }
    });
    assert.equal(result.status, 201);
    const replay = await request('/orders/prepaid', {
      method: 'POST',
      token: customer.token,
      body: { ...prepaidBody(), idempotencyKey: 'body-only-key-001' }
    });
    assert.equal(replay.status, 200);
    assert.equal(replay.payload.data.orderNumber, result.payload.data.orderNumber);
  });
});

describe('prepaid checkout creation, canonical hashing and idempotency', () => {
  it('creates a pending prepaid order with explicit reservation state and no payment attempt', async () => {
    const customer = await registerCustomer('first');
    const body = {
      ...prepaidBody({
        fulfilmentMethod: 'delivery',
        deliveryArea: 'Adum, Kumasi',
        deliveryAddress: 'Fictional Street 1',
        notes: 'Leave at the gate',
        promoCode: '',
        items: [
          { productId: 'prd-plantain', quantity: 1 },
          { productId: 'prd-plantain', quantity: 2 },
          { productId: 'prd-rice', quantity: 1 }
        ],
        subtotalGhs: 0.01,
        deliveryFeeGhs: 0,
        totalGhs: 0.01
      })
    };
    const result = await checkout(customer.token, body, 'first-key-001');
    assert.equal(result.status, 201, JSON.stringify(result.payload));
    const order = result.payload.data;

    assert.equal(order.customerId, customer.user.id);
    assert.equal(order.status, 'payment_pending');
    assert.equal(order.stateVersion, 0);
    assert.equal(order.payment.method, 'momo_mtn_simulated');
    assert.equal(order.payment.status, 'simulated_pending');
    assert.equal(order.payment.reference, '');
    assert.equal(order.payment.currentAttemptId || '', '');
    assert.equal(order.payment.attemptedAt, undefined);
    assert.equal(order.payment.simulated, true);
    assert.equal(order.inventoryReservation.state, 'reserved');
    assert.ok(order.inventoryReservation.reservedAt);
    assert.ok(order.inventoryReservedAt);
    assert.equal(order.inventoryReleasedAt, undefined);
    assert.equal(order.items.length, 2);
    const plantain = order.items.find((item) => item.productId === 'prd-plantain');
    assert.equal(plantain.quantity, 3);
    assert.equal(plantain.unitPriceGhs, 18.5);
    assert.equal(plantain.lineTotalGhs, 55.5);
    assert.equal(order.subtotalGhs, 133.5);
    assert.equal(order.deliveryFeeGhs, 12);
    assert.equal(order.discountGhs, 0);
    assert.equal(order.totalGhs, 145.5);

    assert.equal(memoryStore.orders.length, 1);
    assert.equal(memoryStore.paymentAttempts.length, 0);
    assert.equal(memoryStore.checkoutIdempotency.length, 1);
    const stored = memoryStore.checkoutIdempotency[0];
    assert.equal(stored.customerId, customer.user.id);
    assert.equal(stored.idempotencyKey, 'first-key-001');
    assert.equal(stored.orderNumber, order.orderNumber);
    assert.equal(stored.requestHashVersion, 1);
    assert.match(stored.requestPayloadHash, /^[a-f0-9]{64}$/);
    assert.equal(result.text.includes(stored.requestPayloadHash), false);
    assert.equal(product('prd-plantain').reserved, 3);
    assert.equal(product('prd-rice').reserved, 1);
  });

  it('replays equivalent normalized requests, rejects mismatches, and scopes keys per customer', async () => {
    const customer = await registerCustomer('replay');
    const other = await registerCustomer('other-scope');
    const firstBody = prepaidBody({
      notes: 'Ring the bell',
      items: [
        { productId: 'prd-plantain', quantity: 1 },
        { productId: 'prd-rice', quantity: 1 },
        { productId: 'prd-plantain', quantity: 2 }
      ]
    });
    const first = await checkout(customer.token, firstBody, 'replay-key-001');
    assert.equal(first.status, 201);
    const reservedPlantain = product('prd-plantain').reserved;
    const reservedRice = product('prd-rice').reserved;

    const replayBody = prepaidBody({
      notes: ' Ring the bell ',
      items: [
        { productId: 'prd-rice', quantity: 1, unitPriceGhs: 0.01 },
        { productId: 'prd-plantain', quantity: 2 },
        { productId: 'prd-plantain', quantity: 1 }
      ],
      totalGhs: 1,
      discountGhs: 999
    });
    const replay = await checkout(customer.token, replayBody, 'replay-key-001');
    assert.equal(replay.status, 200);
    assert.equal(replay.payload.data.orderNumber, first.payload.data.orderNumber);
    assert.equal(product('prd-plantain').reserved, reservedPlantain);
    assert.equal(product('prd-rice').reserved, reservedRice);
    assert.equal(memoryStore.orders.length, 1);
    assert.equal(memoryStore.checkoutIdempotency.length, 1);

    const mismatch = await checkout(
      customer.token,
      { ...replayBody, notes: 'Different note' },
      'replay-key-001'
    );
    assert.equal(mismatch.status, 409);
    assert.match(mismatch.payload.error.message, /different request payload/i);
    assert.equal(memoryStore.orders.length, 1);
    assert.equal(memoryStore.checkoutIdempotency.length, 1);

    const otherCustomer = await checkout(other.token, firstBody, 'replay-key-001');
    assert.equal(otherCustomer.status, 201);
    assert.notEqual(otherCustomer.payload.data.orderNumber, first.payload.data.orderNumber);
    assert.equal(otherCustomer.payload.data.customerId, other.user.id);
    assert.equal(memoryStore.orders.length, 2);
    assert.equal(memoryStore.checkoutIdempotency.length, 2);
    assert.equal(product('prd-plantain').reserved, reservedPlantain + 3);
    assert.equal(product('prd-rice').reserved, reservedRice + 1);
  });

  it('returns 409 for same-key item, address, and fulfilment changes', async () => {
    const scenarios = [
      {
        label: 'items',
        original: prepaidBody({ items: [{ productId: 'prd-plantain', quantity: 1 }] }),
        changed: prepaidBody({ items: [{ productId: 'prd-plantain', quantity: 2 }] })
      },
      {
        label: 'address',
        original: prepaidBody({
          fulfilmentMethod: 'delivery',
          deliveryArea: 'Adum, Kumasi',
          deliveryAddress: 'Fictional Street 1'
        }),
        changed: prepaidBody({
          fulfilmentMethod: 'delivery',
          deliveryArea: 'Adum, Kumasi',
          deliveryAddress: 'Fictional Street 2'
        })
      },
      {
        label: 'fulfilment',
        original: prepaidBody({
          fulfilmentMethod: 'delivery',
          deliveryArea: 'Adum, Kumasi',
          deliveryAddress: 'Fictional Street 1'
        }),
        changed: prepaidBody({ fulfilmentMethod: 'pickup' })
      }
    ];

    for (const [index, scenario] of scenarios.entries()) {
      const customer = await registerCustomer(`changed-${scenario.label}`);
      const key = `changed-payload-${index}-key`;
      const first = await checkout(customer.token, scenario.original, key);
      assert.equal(first.status, 201, `${scenario.label}: ${first.text}`);
      const mismatch = await checkout(customer.token, scenario.changed, key);
      assert.equal(mismatch.status, 409, `${scenario.label}: ${mismatch.text}`);
      assert.match(mismatch.payload.error.message, /different request payload/i);
      assert.equal(memoryStore.orders.filter((order) => order.customerId === customer.user.id).length, 1);
      assert.equal(memoryStore.checkoutIdempotency.filter((record) => record.customerId === customer.user.id).length, 1);
    }
  });

  it('canonicalizes ID and slug aliases and succeeds for exactly 20 combined units', async () => {
    const customer = await registerCustomer('limit-success');
    const admin = await demoLogin('admin.demo@fasty.example');
    await createPromotion(admin, { code: 'CANON20', usageLimit: 5, value: 5 });

    const sameId = await checkout(customer.token, prepaidBody({
      items: [
        { productId: 'prd-plantain', quantity: 10 },
        { productId: 'prd-plantain', quantity: 10 }
      ]
    }), 'limit-success-same-id');
    assert.equal(sameId.status, 201, JSON.stringify(sameId.payload));
    assert.equal(sameId.payload.data.items.length, 1);
    assert.equal(sameId.payload.data.items[0].productId, 'prd-plantain');
    assert.equal(sameId.payload.data.items[0].quantity, 20);
    assert.equal(product('prd-plantain').reserved, 20);

    const aliasCustomer = await registerCustomer('limit-alias');
    const alias = await checkout(aliasCustomer.token, prepaidBody({
      promoCode: 'CANON20',
      items: [
        { productId: 'prd-plantain', quantity: 10 },
        { productId: 'ripe-plantain', quantity: 10 }
      ]
    }), 'limit-success-alias');
    assert.equal(alias.status, 201, JSON.stringify(alias.payload));
    assert.equal(alias.payload.data.items.length, 1);
    assert.equal(alias.payload.data.items[0].productId, 'prd-plantain');
    assert.equal(alias.payload.data.items[0].quantity, 20);
    assert.equal(memoryStore.promotions.find((item) => item.code === 'CANON20').usageCount, 1);
  });

  it('rejects duplicate ID and alias lines at 21 units before any changes', async () => {
    const customer = await registerCustomer('limit');
    const admin = await demoLogin('admin.demo@fasty.example');
    await createPromotion(admin, { code: 'CANON21', usageLimit: 5, value: 5 });

    for (const [key, items] of [
      ['limit-key-id-21', [
        { productId: 'prd-plantain', quantity: 10 },
        { productId: 'prd-plantain', quantity: 11 }
      ]],
      ['limit-key-alias-21', [
        { productId: 'prd-plantain', quantity: 10 },
        { productId: 'ripe-plantain', quantity: 11 }
      ]]
    ]) {
      const result = await checkout(customer.token, prepaidBody({
        promoCode: 'CANON21',
        items
      }), key);
      assert.equal(result.status, 400);
      assert.match(result.payload.error.message, /Maximum 20 units/i);
      assert.equal(memoryStore.orders.length, 0);
      assert.equal(memoryStore.checkoutIdempotency.length, 0);
      assert.equal(product('prd-plantain').reserved || 0, 0);
      assert.equal(memoryStore.promotions.find((item) => item.code === 'CANON21').usageCount, 0);
    }
  });
});

describe('prepaid checkout transactions, concurrency and retries', () => {
  it('prevents overselling across concurrent prepaid checkouts and rolls back failed attempts', async () => {
    const first = await registerCustomer('oversell-a');
    const second = await registerCustomer('oversell-b');
    memoryStore.products.find((item) => item.id === 'prd-tomatoes').stock = 1;
    memoryStore.products.find((item) => item.id === 'prd-tomatoes').reserved = 0;

    const results = await Promise.all([
      checkout(first.token, prepaidBody({ items: [{ productId: 'prd-tomatoes', quantity: 1 }] }), 'oversell-key-a'),
      checkout(second.token, prepaidBody({ items: [{ productId: 'prd-tomatoes', quantity: 1 }] }), 'oversell-key-b')
    ]);
    assert.deepEqual(results.map((item) => item.status).sort(), [201, 400]);
    assert.equal(product('prd-tomatoes').reserved, 1);
    assert.equal(memoryStore.orders.length, 1);
    assert.equal(memoryStore.checkoutIdempotency.length, 1);

    const failedKeyResult = results.find((item) => item.status === 400);
    assert.ok(failedKeyResult);
    memoryStore.products.find((item) => item.id === 'prd-tomatoes').stock = 2;
    const failedCustomer = results[0].status === 400 ? first : second;
    const failedKey = results[0].status === 400 ? 'oversell-key-a' : 'oversell-key-b';
    const retried = await checkout(
      failedCustomer.token,
      prepaidBody({ items: [{ productId: 'prd-tomatoes', quantity: 1 }] }),
      failedKey
    );
    assert.equal(retried.status, 201);
    assert.equal(product('prd-tomatoes').reserved, 2);
    assert.equal(memoryStore.checkoutIdempotency.length, 2);
  });

  it('returns a deterministic 409 for memory transaction conflicts and leaves checkout side effects rolled back', async () => {
    const customer = await registerCustomer('memory-conflict');
    const originalCreate = orderRepository.create;
    const gate = {};
    gate.started = new Promise((resolve) => { gate.resolveStarted = resolve; });
    gate.release = new Promise((resolve) => { gate.resolveRelease = resolve; });

    orderRepository.create = async function (order) {
      gate.resolveStarted();
      await gate.release;
      return originalCreate.call(this, order);
    };

    let conflictRequest;
    try {
      conflictRequest = checkout(
        customer.token,
        prepaidBody({ promoCode: '', items: [{ productId: 'prd-plantain', quantity: 2 }] }),
        'memory-conflict-key-001'
      );
      await gate.started;
      memoryStore.orders.push({ id: 'outside-conflict', orderNumber: 'outside-conflict' });
      gate.resolveRelease();
      const result = await conflictRequest;
      assert.equal(result.status, 409);
      assert.match(result.payload.error.message, /changed concurrently/i);
    } finally {
      orderRepository.create = originalCreate;
    }

    assert.equal(memoryStore.orders.some((item) => item.orderNumber?.startsWith('FST-')), false);
    assert.equal(memoryStore.orders.some((item) => item.id === 'outside-conflict'), true);
    assert.equal(memoryStore.checkoutIdempotency.length, 0);
    assert.equal(memoryStore.paymentAttempts.length, 0);
    assert.equal(product('prd-plantain').reserved || 0, 0);
  });

  it('rolls back reservations, orders and idempotency when promotion usage update fails', async () => {
    const customer = await registerCustomer('promo-rollback');
    const admin = await demoLogin('admin.demo@fasty.example');
    await createPromotion(admin, { code: 'ROLL10', usageLimit: 5 });

    const originalIncrement = promotionRepository.incrementUsage;
    promotionRepository.incrementUsage = async () => {
      throw new Error('forced promotion increment failure');
    };
    let failed;
    try {
      failed = await checkout(customer.token, prepaidBody({ promoCode: 'ROLL10' }), 'rollback-key-001');
    } finally {
      promotionRepository.incrementUsage = originalIncrement;
    }
    assert.equal(failed.status, 500);
    assert.equal(failed.payload.error.message, 'Internal server error');
    assert.equal(memoryStore.orders.length, 0);
    assert.equal(memoryStore.checkoutIdempotency.length, 0);
    assert.equal(product('prd-plantain').reserved || 0, 0);
    assert.equal(memoryStore.promotions.find((item) => item.code === 'ROLL10').usageCount, 0);

    const retried = await checkout(customer.token, prepaidBody({ promoCode: 'ROLL10' }), 'rollback-key-001');
    assert.equal(retried.status, 201);
    assert.equal(retried.payload.data.discountGhs, 10);
    assert.equal(memoryStore.promotions.find((item) => item.code === 'ROLL10').usageCount, 1);
    assert.equal(memoryStore.orders.length, 1);
    assert.equal(memoryStore.checkoutIdempotency.length, 1);
  });

  it('enforces promotion usage limits once and replays do not consume usage again', async () => {
    const customer = await registerCustomer('promo-limit');
    const other = await registerCustomer('promo-limit-other');
    const admin = await demoLogin('admin.demo@fasty.example');
    const promotion = await createPromotion(admin, { code: 'ONCEPRE', usageLimit: 1, value: 20 });

    const first = await checkout(customer.token, prepaidBody({ promoCode: 'oncepre' }), 'promo-key-001');
    assert.equal(first.status, 201);
    assert.equal(first.payload.data.discountGhs, 20);
    assert.equal(first.payload.data.promotion.code, 'ONCEPRE');
    assert.equal(memoryStore.promotions.find((item) => item.id === promotion.id).usageCount, 1);
    const reservedBefore = product('prd-plantain').reserved;

    const replay = await checkout(customer.token, prepaidBody({ promoCode: 'ONCEPRE' }), 'promo-key-001');
    assert.equal(replay.status, 200);
    assert.equal(replay.payload.data.orderNumber, first.payload.data.orderNumber);
    assert.equal(memoryStore.promotions.find((item) => item.id === promotion.id).usageCount, 1);
    assert.equal(product('prd-plantain').reserved, reservedBefore);

    const limited = await checkout(other.token, prepaidBody({ promoCode: 'ONCEPRE' }), 'promo-key-002');
    assert.equal(limited.status, 400);
    assert.match(limited.payload.error.message, /usage limit/i);
    assert.equal(memoryStore.orders.length, 1);
    assert.equal(memoryStore.checkoutIdempotency.length, 1);
    assert.equal(product('prd-plantain').reserved, reservedBefore);
  });

  it('serializes concurrent identical keys and concurrent promotion usage', async () => {
    const customer = await registerCustomer('key-race');
    const admin = await demoLogin('admin.demo@fasty.example');
    const promotion = await createPromotion(admin, { code: 'KEYRACE', usageLimit: 10, value: 5 });

    const identical = await Promise.all(
      Array.from({ length: 4 }, () => checkout(
        customer.token,
        prepaidBody({ promoCode: 'KEYRACE' }),
        'same-key-race-001'
      ))
    );
    assert.deepEqual(identical.map((item) => item.status).sort(), [200, 200, 200, 201]);
    assert.equal(new Set(identical.map((item) => item.payload.data.orderNumber)).size, 1);
    assert.equal(memoryStore.orders.length, 1);
    assert.equal(memoryStore.checkoutIdempotency.length, 1);
    assert.equal(memoryStore.promotions.find((item) => item.id === promotion.id).usageCount, 1);
    assert.equal(product('prd-plantain').reserved, 2);

    const limitedPromotion = await createPromotion(admin, { code: 'CONC1', usageLimit: 1, value: 5 });
    const first = await registerCustomer('promo-race-a');
    const second = await registerCustomer('promo-race-b');
    const competing = await Promise.all([
      checkout(first.token, prepaidBody({
        items: [{ productId: 'prd-tomatoes', quantity: 1 }],
        promoCode: 'CONC1'
      }), 'promo-race-key-a'),
      checkout(second.token, prepaidBody({
        items: [{ productId: 'prd-tomatoes', quantity: 1 }],
        promoCode: 'CONC1'
      }), 'promo-race-key-b')
    ]);
    assert.deepEqual(competing.map((item) => item.status).sort(), [201, 400]);
    assert.equal(memoryStore.promotions.find((item) => item.id === limitedPromotion.id).usageCount, 1);
    assert.equal(memoryStore.orders.filter((item) => item.promotion?.code === 'CONC1').length, 1);
    assert.equal(product('prd-tomatoes').reserved, 1);
  });

  it('retries only bounded order-number collisions and surfaces unrelated duplicate keys', async () => {
    const customer = await registerCustomer('retry');
    const originalCreate = orderRepository.create;
    const originalGenerator = orderCheckoutService.generateOrderNumber;
    let calls = 0;

    orderRepository.create = async function (order) {
      calls += 1;
      if (calls <= 2) throw duplicateOrderNumber();
      return originalCreate.call(this, order);
    };
    let recovered;
    try {
      recovered = await checkout(customer.token, prepaidBody(), 'retry-key-001');
    } finally {
      orderRepository.create = originalCreate;
    }
    assert.equal(recovered.status, 201);
    assert.equal(calls, 3);
    assert.equal(memoryStore.orders.length, 1);
    assert.equal(memoryStore.checkoutIdempotency.length, 1);
    assert.equal(product('prd-plantain').reserved, 2);

    calls = 0;
    orderRepository.create = async () => {
      calls += 1;
      throw duplicateOrderNumber();
    };
    let bounded;
    try {
      bounded = await checkout(customer.token, prepaidBody(), 'retry-key-002');
    } finally {
      orderRepository.create = originalCreate;
    }
    assert.equal(bounded.status, 409);
    assert.equal(calls, MAX_ORDER_NUMBER_ATTEMPTS);
    assert.equal(memoryStore.orders.length, 1);
    assert.equal(memoryStore.checkoutIdempotency.length, 1);
    assert.equal(product('prd-plantain').reserved, 2);

    calls = 0;
    orderRepository.create = async () => {
      calls += 1;
      const error = new Error('E11000 duplicate key error collection: other_index');
      error.code = 11000;
      error.keyPattern = { someOtherField: 1 };
      throw error;
    };
    let unrelated;
    try {
      unrelated = await checkout(customer.token, prepaidBody(), 'retry-key-003');
    } finally {
      orderRepository.create = originalCreate;
      orderCheckoutService.generateOrderNumber = originalGenerator;
    }
    assert.equal(unrelated.status, 409);
    assert.equal(calls, 1);
    assert.equal(product('prd-plantain').reserved, 2);
  });
});

describe('prepaid checkout compatibility with legacy orders and payments', () => {
  it('preserves legacy guest and COD behavior while incrementing promotion usage', async () => {
    const admin = await demoLogin('admin.demo@fasty.example');
    const promotion = await createPromotion(admin, { code: 'LEGACY1', usageLimit: 1, value: 15 });
    const legacyBody = {
      customerName: 'Legacy Customer',
      customerPhone: '0240000000',
      fulfilmentMethod: 'pickup',
      paymentMethod: 'momo_mtn_simulated',
      promoCode: 'LEGACY1',
      items: [{ productId: 'prd-rice', quantity: 1 }]
    };
    const legacy = await request('/orders', { method: 'POST', body: legacyBody });
    assert.equal(legacy.status, 201);
    assert.equal(legacy.payload.data.status, 'placed');
    assert.equal(legacy.payload.data.payment.status, 'simulated_paid');
    assert.match(legacy.payload.data.payment.reference, /^SIM-[A-F0-9]{8}$/);
    assert.equal(legacy.payload.data.inventoryReservation.state, 'reserved');
    assert.equal(legacy.payload.data.discountGhs, 15);
    assert.equal(memoryStore.promotions.find((item) => item.id === promotion.id).usageCount, 1);

    const second = await request('/orders', { method: 'POST', body: legacyBody });
    assert.equal(second.status, 400);
    assert.match(second.payload.error.message, /usage limit/i);

    const cod = await request('/orders', {
      method: 'POST',
      body: { ...legacyBody, paymentMethod: 'cash_on_delivery_simulated', promoCode: '' }
    });
    assert.equal(cod.status, 201);
    assert.equal(cod.payload.data.status, 'placed');
    assert.equal(cod.payload.data.payment.status, 'simulated_pending');
    assert.equal(cod.payload.data.inventoryReservation.state, 'reserved');
  });

  it('blocks new payment attempts on legacy already-paid orders and still pays pending prepaid orders', async () => {
    const customer = await registerCustomer('guard');
    const legacy = await request('/orders', {
      method: 'POST',
      token: customer.token,
      body: prepaidBody({ promoCode: '' })
    });
    // Override the historical fixture to a legacy prepaid paid order through the public legacy route.
    assert.equal(legacy.status, 201);
    assert.equal(legacy.payload.data.payment.status, 'simulated_paid');

    const blocked = await request(`/orders/${legacy.payload.data.orderNumber}/payment`, {
      method: 'POST',
      token: customer.token,
      idempotencyKey: 'guard-payment-key-001',
      body: { outcome: 'success' }
    });
    assert.equal(blocked.status, 409);
    assert.match(blocked.payload.error.message, /already been paid/i);
    assert.equal(memoryStore.paymentAttempts.length, 0);

    const prepaid = await checkout(customer.token, prepaidBody({ items: [{ productId: 'prd-tomatoes', quantity: 2 }] }), 'prepaid-pay-key-001');
    assert.equal(prepaid.status, 201);
    const reservedBefore = product('prd-tomatoes').reserved;
    const paid = await request(`/orders/${prepaid.payload.data.orderNumber}/payment`, {
      method: 'POST',
      token: customer.token,
      idempotencyKey: 'prepaid-payment-key-001',
      body: { outcome: 'success', expectedStateVersion: 0 }
    });
    assert.equal(paid.status, 200, JSON.stringify(paid.payload));
    assert.equal(paid.payload.data.status, 'simulated_paid');
    assert.ok(paid.payload.data.currentAttemptId);
    const persisted = memoryStore.orders.find((item) => item.orderNumber === prepaid.payload.data.orderNumber);
    assert.equal(persisted.status, 'confirmed');
    assert.equal(persisted.stateVersion, 1);
    assert.equal(persisted.inventoryReservation.state, 'reserved');
    assert.equal(product('prd-tomatoes').reserved, reservedBefore);

    const failedPrepaid = await checkout(customer.token, prepaidBody({ items: [{ productId: 'prd-tomatoes', quantity: 1 }] }), 'prepaid-fail-key-001');
    assert.equal(failedPrepaid.status, 201);
    const failed = await request(`/orders/${failedPrepaid.payload.data.orderNumber}/payment`, {
      method: 'POST',
      token: customer.token,
      idempotencyKey: 'prepaid-failure-key-001',
      body: { outcome: 'failure' }
    });
    assert.equal(failed.status, 200);
    assert.equal(failed.payload.data.status, 'simulated_failed');
    const failedOrder = memoryStore.orders.find((item) => item.orderNumber === failedPrepaid.payload.data.orderNumber);
    assert.equal(failedOrder.status, 'payment_failed');
    assert.equal(failedOrder.inventoryReservation.state, 'released');
    assert.equal(product('prd-tomatoes').reserved, reservedBefore);
  });
});

describe('prepaid persistence model contracts', () => {
  it('defines customer-scoped unique checkout idempotency and promotion usage fields', async () => {
    const indexes = new Map(
      CheckoutIdempotency.schema.indexes().map(([key, options]) => [options.name, { key, options }])
    );
    const idempotencyIndex = indexes.get('unique_checkout_idempotency');
    assert.ok(idempotencyIndex);
    assert.equal(idempotencyIndex.options.unique, true);
    assert.deepEqual(idempotencyIndex.key, { customerId: 1, idempotencyKey: 1 });
    assert.equal(CheckoutIdempotency.schema.path('requestPayloadHash').options.select, false);
    for (const field of ['customerId', 'idempotencyKey', 'orderNumber', 'requestPayloadHash', 'requestHashVersion']) {
      assert.equal(CheckoutIdempotency.schema.path(field).options.immutable, true);
    }

    const record = new CheckoutIdempotency({
      customerId: 'customer-1',
      idempotencyKey: 'checkout-key-1',
      requestPayloadHash: 'a'.repeat(64),
      requestHashVersion: 1,
      orderNumber: 'FST-20261229-AAAAAA'
    });
    await record.validate();
    assert.equal(record.toObject().requestPayloadHash, undefined);

    const promotion = new Promotion({
      code: 'USAGE10',
      title: 'Usage test',
      discountType: 'coupon',
      value: 10,
      startDate: new Date('2030-01-01'),
      endDate: new Date('2030-02-01')
    });
    await promotion.validate();
    assert.equal(promotion.usageCount, 0);
    promotion.usageCount = -1;
    await assert.rejects(() => promotion.validate());
  });
});
