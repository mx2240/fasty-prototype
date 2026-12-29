import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { createApp } from '../src/app.js';
import { memoryStore } from '../src/repositories/memoryStore.js';
import { paymentRepository } from '../src/repositories/paymentRepository.js';
import { orderRepository } from '../src/repositories/orderRepository.js';
import { inventoryRepository } from '../src/repositories/inventoryRepository.js';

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

async function registerCustomer(label) {
  const response = await request('/auth/register', {
    method: 'POST',
    body: {
      name: `Payment ${label}`,
      email: `${label.toLowerCase()}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`,
      password: 'correct horse battery'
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

async function createOrder(token, {
  paymentMethod = 'cash_on_delivery_simulated',
  productId = 'prd-plantain',
  quantity = 1
} = {}) {
  const response = await request('/orders', {
    method: 'POST',
    token,
    body: {
      customerName: 'Payment Customer',
      customerPhone: '0240000000',
      fulfilmentMethod: 'pickup',
      paymentMethod,
      items: [{ productId, quantity }]
    }
  });
  assert.equal(response.status, 201);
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

function product(productId) {
  return memoryStore.products.find((item) => item.id === productId);
}

function reservedOf(productId) {
  return Number(product(productId).reserved || 0);
}

function versionOf(orderNumber) {
  return Number(memoryStore.orders.find((item) => item.orderNumber === orderNumber)?.stateVersion || 0);
}

before(async () => {
  server = createApp().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));
beforeEach(() => memoryStore.reset());

describe('POST /api/v1/orders/:orderNumber/payment controller integration', () => {
  it('1. requires authentication and the customer role', async () => {
    const { token } = await registerCustomer('auth');
    const order = await createOrder(token);

    assert.equal((await pay(order.orderNumber, { body: { outcome: 'success' }, idempotencyKey: 'auth-key-001' })).status, 401);
    assert.equal((await pay(order.orderNumber, {
      token: 'not-a-valid-session-token', body: { outcome: 'success' }, idempotencyKey: 'auth-key-002'
    })).status, 401);

    const adminToken = await demoLogin('admin.demo@fasty.example');
    const warehouseToken = await demoLogin('warehouse.demo@fasty.example');
    assert.equal((await pay(order.orderNumber, {
      token: adminToken, body: { outcome: 'success' }, idempotencyKey: 'auth-key-003'
    })).status, 403);
    assert.equal((await pay(order.orderNumber, {
      token: warehouseToken, body: { outcome: 'success' }, idempotencyKey: 'auth-key-004'
    })).status, 403);

    assert.equal(memoryStore.paymentAttempts.length, 0);
    assert.equal(memoryStore.orders.find((item) => item.orderNumber === order.orderNumber).status, 'placed');
  });

  it('2. validates order reference format, existence, and customer ownership', async () => {
    const owner = await registerCustomer('owner');
    const stranger = await registerCustomer('stranger');
    const order = await createOrder(owner.token);

    assert.equal((await pay('NOT-AN-ORDER', {
      token: owner.token, body: { outcome: 'success' }, idempotencyKey: 'owner-key-001'
    })).status, 400);
    assert.equal((await pay('FST-20990101-ABCDEF', {
      token: owner.token, body: { outcome: 'success' }, idempotencyKey: 'owner-key-002'
    })).status, 404);

    const crossCustomer = await pay(order.orderNumber, {
      token: stranger.token, body: { outcome: 'success' }, idempotencyKey: 'owner-key-003'
    });
    assert.equal(crossCustomer.status, 403);
    assert.equal(crossCustomer.payload.success, false);

    const ownerPaid = await pay(order.orderNumber, {
      token: owner.token, body: { outcome: 'success' }, idempotencyKey: 'shared-scope-key'
    });
    assert.equal(ownerPaid.status, 200);
    assert.equal((await pay(order.orderNumber, {
      token: stranger.token, body: { outcome: 'success' }, idempotencyKey: 'shared-scope-key'
    })).status, 403);

    assert.equal(memoryStore.paymentAttempts.filter((item) => item.customerId === stranger.user.id).length, 0);
    assert.equal(memoryStore.paymentAttempts.length, 1);
  });

  it('3. rejects missing, malformed, or mismatched idempotency keys before any data changes', async () => {
    const { token } = await registerCustomer('idem');
    const order = await createOrder(token, { quantity: 2 });
    const reserved = product('prd-plantain').reserved;

    const invalidRequests = [
      { body: { outcome: 'success' } },
      { body: { outcome: 'success', idempotencyKey: 'short' } },
      { body: { outcome: 'success' }, idempotencyKey: 'short' },
      { body: { outcome: 'success' }, idempotencyKey: 'has spaces inside' },
      { body: { outcome: 'success' }, idempotencyKey: 'a'.repeat(121) },
      { body: { outcome: 'success', idempotencyKey: 'body-key-1234' }, idempotencyKey: 'header-key-123' }
    ];
    for (const options of invalidRequests) {
      const result = await pay(order.orderNumber, { token, ...options });
      assert.equal(result.status, 400);
      assert.equal(result.payload.success, false);
    }

    assert.equal(memoryStore.paymentAttempts.length, 0);
    assert.equal(memoryStore.paymentIdempotency.size, 0);
    assert.equal(product('prd-plantain').reserved, reserved);
    const persisted = memoryStore.orders.find((item) => item.orderNumber === order.orderNumber);
    assert.equal(versionOf(order.orderNumber), 0);
    assert.equal(persisted.status, 'placed');
  });

  it('4. rejects unsupported payment methods and invalid transition fields before data changes', async () => {
    const { token } = await registerCustomer('method');
    const order = await createOrder(token, { paymentMethod: 'momo_mtn_simulated' });
    const reserved = product('prd-plantain').reserved;

    const bodies = [
      { outcome: 'success', paymentMethod: 'paypal_live' },
      { outcome: 'success', paymentMethod: 'card_simulated' },
      { outcome: 'verified_success' },
      { outcome: 'refunded' },
      { outcome: 'success', expectedStateVersion: -1 },
      { outcome: 'success', expectedStateVersion: 1.5 },
      { outcome: 'success', expectedStateVersion: '0' }
    ];
    for (const body of bodies) {
      const result = await pay(order.orderNumber, {
        token, body, idempotencyKey: `method-key-${bodies.indexOf(body)}`
      });
      assert.equal(result.status, 400, JSON.stringify(body));
    }

    assert.equal(memoryStore.paymentAttempts.length, 0);
    assert.equal(product('prd-plantain').reserved, reserved);
    assert.equal(memoryStore.orders.find((item) => item.orderNumber === order.orderNumber).status, 'placed');
  });

  it('5. confirms payment through the repository and keeps the order.payment projection consistent', async () => {
    const { token } = await registerCustomer('confirm');
    const baseReserved = reservedOf('prd-tomatoes');
    const baseStock = product('prd-tomatoes').stock;
    const order = await createOrder(token, { productId: 'prd-tomatoes', quantity: 2 });
    assert.equal(product('prd-tomatoes').reserved, baseReserved + 2);

    const result = await pay(order.orderNumber, {
      token,
      body: { outcome: 'success', paymentMethod: 'cash_on_delivery_simulated', expectedStateVersion: 0 },
      idempotencyKey: 'confirm-header-key-01'
    });
    assert.equal(result.status, 200);
    assert.equal(result.payload.message, 'Simulated payment success.');
    assert.deepEqual(result.payload.meta, { simulated: true, prototype: true });

    const data = result.payload.data;
    assert.equal(data.status, 'simulated_paid');
    assert.equal(data.method, 'cash_on_delivery_simulated');
    assert.equal(data.simulated, true);
    assert.equal(data.lastOutcome, 'success');
    assert.ok(data.reference.startsWith('SIM-'));
    assert.ok(data.currentAttemptId);
    assert.ok(data.attemptedAt);
    assert.equal('requestPayloadHash' in data, false);
    assert.equal(result.text.includes('confirm-header-key-01'), false);

    const attempt = await paymentRepository.findByAttemptId(data.currentAttemptId, {
      customerId: memoryStore.orders.find((item) => item.orderNumber === order.orderNumber).customerId
    });
    assert.ok(attempt);
    assert.equal(attempt.status, 'simulated_paid');
    assert.equal(attempt.isCurrent, true);
    assert.equal(attempt.paymentReference, data.reference);
    assert.equal(attempt.amountGhs, order.totalGhs);
    assert.equal(attempt.currency, 'GHS');
    assert.equal(attempt.requestPayloadHash, undefined);
    const stored = memoryStore.paymentAttempts.find((item) => item.attemptId === attempt.attemptId);
    assert.ok(stored.requestPayloadHash);
    assert.equal(result.text.includes(stored.requestPayloadHash), false);

    const persisted = memoryStore.orders.find((item) => item.orderNumber === order.orderNumber);
    assert.equal(persisted.status, 'confirmed');
    assert.equal(persisted.stateVersion, 1);
    assert.deepEqual(persisted.payment, data);

    // Confirmation neither releases nor commits stock.
    assert.equal(product('prd-tomatoes').reserved, baseReserved + 2);
    assert.equal(product('prd-tomatoes').stock, baseStock);

    const statusView = await request(`/orders/${order.orderNumber}/payment`, { token });
    assert.equal(statusView.status, 200);
    assert.deepEqual(statusView.payload.data, data);
  });

  it('6. replays the original result for identical key and payload without duplicate transitions', async () => {
    const { token } = await registerCustomer('replay');
    const successOrder = await createOrder(token, { productId: 'prd-tomatoes', quantity: 1 });

    const first = await pay(successOrder.orderNumber, {
      token, body: { outcome: 'success' }, idempotencyKey: 'replay-success-key'
    });
    assert.equal(first.status, 200);
    const replay = await pay(successOrder.orderNumber, {
      token, body: { outcome: 'success', idempotencyKey: 'replay-success-key' }, idempotencyKey: 'replay-success-key'
    });
    assert.equal(replay.status, 200);
    assert.equal(replay.payload.message, 'The payment request was already processed.');
    assert.deepEqual(replay.payload.data, first.payload.data);
    assert.equal(memoryStore.paymentAttempts.length, 1);
    assert.equal(memoryStore.orders.find((item) => item.orderNumber === successOrder.orderNumber).stateVersion, 1);

    const failureOrder = await createOrder(token, { productId: 'prd-plantain', quantity: 2 });
    const baseReserved = product('prd-plantain').reserved;
    const failFirst = await pay(failureOrder.orderNumber, {
      token, body: { outcome: 'failure' }, idempotencyKey: 'replay-failure-key'
    });
    assert.equal(failFirst.status, 200);
    assert.equal(product('prd-plantain').reserved, baseReserved - 2);
    const failReplay = await pay(failureOrder.orderNumber, {
      token, body: { outcome: 'failure' }, idempotencyKey: 'replay-failure-key'
    });
    assert.equal(failReplay.status, 200);
    assert.equal(failReplay.payload.message, 'The payment request was already processed.');
    assert.deepEqual(failReplay.payload.data, failFirst.payload.data);
    assert.equal(product('prd-plantain').reserved, baseReserved - 2);
    assert.equal(memoryStore.orders.find((item) => item.orderNumber === failureOrder.orderNumber).stateVersion, 1);

    const pendingOrder = await createOrder(token);
    const pendingFirst = await pay(pendingOrder.orderNumber, {
      token, body: { outcome: 'pending' }, idempotencyKey: 'replay-pending-key'
    });
    assert.equal(pendingFirst.status, 200);
    assert.equal(pendingFirst.payload.data.status, 'simulated_pending');
    const pendingReplay = await pay(pendingOrder.orderNumber, {
      token, body: { outcome: 'pending' }, idempotencyKey: 'replay-pending-key'
    });
    assert.equal(pendingReplay.status, 200);
    assert.deepEqual(pendingReplay.payload.data, pendingFirst.payload.data);
    assert.equal(memoryStore.paymentAttempts.filter((item) => item.orderNumber === pendingOrder.orderNumber).length, 1);
  });

  it('7. returns deterministic 409 when the same key is reused with a different payload', async () => {
    const { token } = await registerCustomer('mismatch');
    const order = await createOrder(token);
    const original = await pay(order.orderNumber, {
      token, body: { outcome: 'success' }, idempotencyKey: 'mismatch-key-001'
    });
    assert.equal(original.status, 200);

    const differentOutcomes = [
      await pay(order.orderNumber, { token, body: { outcome: 'failure' }, idempotencyKey: 'mismatch-key-001' }),
      await pay(order.orderNumber, { token, body: { outcome: 'failure' }, idempotencyKey: 'mismatch-key-001' })
    ];
    for (const result of differentOutcomes) {
      assert.equal(result.status, 409);
      assert.equal(result.payload.success, false);
      assert.equal(result.payload.error.message, differentOutcomes[0].payload.error.message);
      assert.equal(result.payload.error.stack, undefined);
    }

    const differentVersion = await pay(order.orderNumber, {
      token, body: { outcome: 'success', expectedStateVersion: 0 }, idempotencyKey: 'mismatch-key-001'
    });
    assert.equal(differentVersion.status, 409);

    const persisted = memoryStore.orders.find((item) => item.orderNumber === order.orderNumber);
    assert.equal(persisted.status, 'confirmed');
    assert.equal(persisted.stateVersion, 1);
    assert.equal(persisted.payment.reference, original.payload.data.reference);
    assert.equal(memoryStore.paymentAttempts.length, 1);
  });

  it('8. rejects stale expectedStateVersion before superseding attempts or consuming keys', async () => {
    const { token } = await registerCustomer('stale');
    const order = await createOrder(token);

    const pending = await pay(order.orderNumber, {
      token, body: { outcome: 'pending' }, idempotencyKey: 'stale-pending-001'
    });
    assert.equal(pending.status, 200);
    const originalAttemptId = pending.payload.data.currentAttemptId;

    const stale = await pay(order.orderNumber, {
      token, body: { outcome: 'success', expectedStateVersion: 5 }, idempotencyKey: 'stale-key-00001'
    });
    assert.equal(stale.status, 409);
    assert.equal(memoryStore.paymentAttempts.length, 1);
    const untouched = memoryStore.paymentAttempts[0];
    assert.equal(untouched.attemptId, originalAttemptId);
    assert.equal(untouched.status, 'simulated_pending');
    assert.equal(untouched.isCurrent, true);
    assert.equal(versionOf(order.orderNumber), 0);

    // The rejected request never persisted the key, so it remains usable.
    const corrected = await pay(order.orderNumber, {
      token, body: { outcome: 'success', expectedStateVersion: 0 }, idempotencyKey: 'stale-key-00001'
    });
    assert.equal(corrected.status, 200);
    assert.equal(corrected.payload.data.status, 'simulated_paid');
  });

  it('9. delegates failure to repository, releases stock once, and blocks later transitions with 409', async () => {
    const { token } = await registerCustomer('fail');
    const baseReserved = reservedOf('prd-tomatoes');
    const baseStock = product('prd-tomatoes').stock;
    const order = await createOrder(token, { productId: 'prd-tomatoes', quantity: 2 });
    assert.equal(product('prd-tomatoes').reserved, baseReserved + 2);

    const failed = await pay(order.orderNumber, {
      token, body: { outcome: 'failure' }, idempotencyKey: 'failure-only-key1'
    });
    assert.equal(failed.status, 200);
    assert.equal(failed.payload.data.status, 'simulated_failed');
    assert.equal(failed.payload.data.lastOutcome, 'failure');
    assert.equal(failed.payload.data.simulated, true);

    const persisted = memoryStore.orders.find((item) => item.orderNumber === order.orderNumber);
    assert.equal(persisted.status, 'payment_failed');
    assert.ok(persisted.inventoryReleasedAt);
    assert.equal(persisted.stateVersion, 1);
    assert.equal(product('prd-tomatoes').reserved, baseReserved);
    assert.equal(product('prd-tomatoes').stock, baseStock);
    assert.equal(memoryStore.paymentAttempts[0].status, 'simulated_failed');

    const retrySuccess = await pay(order.orderNumber, {
      token, body: { outcome: 'success' }, idempotencyKey: 'failure-after-key1'
    });
    assert.equal(retrySuccess.status, 409);
    const retryFailure = await pay(order.orderNumber, {
      token, body: { outcome: 'failure' }, idempotencyKey: 'failure-after-key2'
    });
    assert.equal(retryFailure.status, 409);

    assert.equal(product('prd-tomatoes').reserved, baseReserved);
    assert.equal(memoryStore.paymentAttempts.length, 1);
  });

  it('10. rejects cancellation-pending and cancelled orders with 409 without altering cancellation', async () => {
    const { token } = await registerCustomer('cancel');
    const pendingOrder = await createOrder(token);
    const cancelResponse = await request(`/orders/${pendingOrder.orderNumber}/cancel`, {
      method: 'POST',
      token,
      body: { reason: 'changed_mind', note: 'No longer needed' }
    });
    assert.equal(cancelResponse.status, 200);
    assert.equal(cancelResponse.payload.data.status, 'cancellation_requested');
    assert.equal(cancelResponse.payload.data.cancellation.status, 'pending');
    const pendingReserved = product('prd-plantain').reserved;

    assert.equal((await pay(pendingOrder.orderNumber, {
      token, body: { outcome: 'success' }, idempotencyKey: 'cancel-pay-key-01'
    })).status, 409);
    assert.equal((await pay(pendingOrder.orderNumber, {
      token, body: { outcome: 'failure' }, idempotencyKey: 'cancel-pay-key-02'
    })).status, 409);

    const storedPending = memoryStore.orders.find((item) => item.orderNumber === pendingOrder.orderNumber);
    assert.equal(storedPending.cancellation.status, 'pending');
    assert.equal(storedPending.cancellation.reason, 'changed_mind');
    assert.equal(storedPending.payment.status, 'simulated_pending');

    const cancelledOrder = await createOrder(token);
    await orderRepository.update(cancelledOrder.orderNumber, {
      status: 'cancelled',
      cancellation: { ...(cancelledOrder.cancellation || {}), status: 'approved' }
    });
    const cancelledReserved = product('prd-plantain').reserved;
    assert.equal((await pay(cancelledOrder.orderNumber, {
      token, body: { outcome: 'success' }, idempotencyKey: 'cancel-pay-key-03'
    })).status, 409);
    assert.equal((await pay(cancelledOrder.orderNumber, {
      token, body: { outcome: 'failure' }, idempotencyKey: 'cancel-pay-key-04'
    })).status, 409);

    assert.equal(memoryStore.paymentAttempts.length, 0);
    assert.equal(product('prd-plantain').reserved, cancelledReserved);
    assert.ok(cancelledReserved > pendingReserved);
  });

  it('11. rejects fulfilled orders and reservation-ineligible orders with 409', async () => {
    const { token } = await registerCustomer('reserve');
    const fulfilled = await createOrder(token, { productId: 'prd-tomatoes' });
    await orderRepository.update(fulfilled.orderNumber, {
      status: 'delivered',
      inventoryCommittedAt: new Date()
    });
    assert.equal((await pay(fulfilled.orderNumber, {
      token, body: { outcome: 'success' }, idempotencyKey: 'reserve-key-0001'
    })).status, 409);

    const released = await createOrder(token, { productId: 'prd-plantain' });
    await orderRepository.update(released.orderNumber, {
      inventoryReservation: { state: 'released', releasedAt: new Date() },
      inventoryReleasedAt: new Date()
    });
    assert.equal((await pay(released.orderNumber, {
      token, body: { outcome: 'failure' }, idempotencyKey: 'reserve-key-0002'
    })).status, 409);
    assert.equal((await pay(released.orderNumber, {
      token, body: { outcome: 'success' }, idempotencyKey: 'reserve-key-0003'
    })).status, 409);

    const expired = await createOrder(token, { productId: 'prd-tomatoes' });
    const tomatoesReserved = reservedOf('prd-tomatoes');
    await orderRepository.update(expired.orderNumber, {
      inventoryReservation: { state: 'reservation_expired' }
    });
    assert.equal((await pay(expired.orderNumber, {
      token, body: { outcome: 'success' }, idempotencyKey: 'reserve-key-0004'
    })).status, 409);

    assert.equal(memoryStore.paymentAttempts.length, 0);
    assert.equal(product('prd-tomatoes').reserved, tomatoesReserved);
  });

  it('12. rejects superseded attempts on replay and ignores client-supplied attempt IDs', async () => {
    const { token } = await registerCustomer('supersede');
    const order = await createOrder(token);

    const firstPending = await pay(order.orderNumber, {
      token, body: { outcome: 'pending' }, idempotencyKey: 'supersede-key-001'
    });
    assert.equal(firstPending.status, 200);
    const secondPending = await pay(order.orderNumber, {
      token, body: { outcome: 'pending' }, idempotencyKey: 'supersede-key-002'
    });
    assert.equal(secondPending.status, 200);
    assert.notEqual(secondPending.payload.data.currentAttemptId, firstPending.payload.data.currentAttemptId);

    const oldReplay = await pay(order.orderNumber, {
      token, body: { outcome: 'pending' }, idempotencyKey: 'supersede-key-001'
    });
    assert.equal(oldReplay.status, 409);
    assert.equal(memoryStore.paymentAttempts[0].isCurrent, false);
    assert.equal(memoryStore.paymentAttempts[0].failureReason, 'superseded');

    // Unknown attemptId field is stripped; a fresh attempt is created by the server.
    const confirmed = await pay(order.orderNumber, {
      token,
      body: { outcome: 'success', attemptId: firstPending.payload.data.currentAttemptId },
      idempotencyKey: 'supersede-key-003'
    });
    assert.equal(confirmed.status, 200);
    assert.equal(confirmed.payload.data.status, 'simulated_paid');
    assert.notEqual(confirmed.payload.data.currentAttemptId, firstPending.payload.data.currentAttemptId);
    assert.equal(memoryStore.paymentAttempts.filter((item) => item.isCurrent).length, 1);

    assert.equal((await pay(order.orderNumber, {
      token, body: { outcome: 'pending' }, idempotencyKey: 'supersede-key-002'
    })).status, 409);
  });

  it('13. handles concurrent identical and competing requests without double transitions', async () => {
    const { token } = await registerCustomer('concurrent');
    const sameOrder = await createOrder(token, { productId: 'prd-plantain', quantity: 1 });
    const identical = await Promise.all(
      Array.from({ length: 4 }, () => pay(sameOrder.orderNumber, {
        token, body: { outcome: 'success' }, idempotencyKey: 'concurrent-same-key'
      }))
    );
    assert.deepEqual(identical.map((item) => item.status), [200, 200, 200, 200]);
    const references = new Set(identical.map((item) => item.payload.data.reference));
    const attemptIds = new Set(identical.map((item) => item.payload.data.currentAttemptId));
    assert.equal(references.size, 1);
    assert.equal(attemptIds.size, 1);
    assert.equal(memoryStore.paymentAttempts.filter((item) => item.orderNumber === sameOrder.orderNumber).length, 1);
    assert.equal(memoryStore.orders.find((item) => item.orderNumber === sameOrder.orderNumber).stateVersion, 1);

    const competeOrder = await createOrder(token, { productId: 'prd-tomatoes', quantity: 2 });
    const competing = await Promise.all(
      Array.from({ length: 4 }, (_, index) => pay(competeOrder.orderNumber, {
        token, body: { outcome: 'success' }, idempotencyKey: `compete-success-${index}`
      }))
    );
    assert.deepEqual(competing.map((item) => item.status).sort(), [200, 409, 409, 409]);
    assert.equal(memoryStore.paymentAttempts.filter((item) => item.orderNumber === competeOrder.orderNumber && item.isCurrent).length, 1);
    assert.equal(memoryStore.orders.find((item) => item.orderNumber === competeOrder.orderNumber).stateVersion, 1);

    const baseReserved = product('prd-plantain').reserved;
    const failRaceOrder = await createOrder(token, { productId: 'prd-plantain', quantity: 2 });
    const failures = await Promise.all(
      Array.from({ length: 4 }, (_, index) => pay(failRaceOrder.orderNumber, {
        token, body: { outcome: 'failure' }, idempotencyKey: `compete-failure-${index}`
      }))
    );
    assert.deepEqual(failures.map((item) => item.status).sort(), [200, 409, 409, 409]);
    assert.equal(product('prd-plantain').reserved, baseReserved);
  });

  it('14. never promotes simulated payments to verified states and sanitizes 500 errors', async () => {
    const { token } = await registerCustomer('internal');
    const order = await createOrder(token, { paymentMethod: 'momo_mtn_simulated' });

    const originalConfirm = paymentRepository.confirmPayment;
    paymentRepository.confirmPayment = async () => {
      throw new Error('MongoServerError: mongodb://admin:supersecret@db.internal:27017 failed\n    at Driver (/srv/app/node_modules/mongodb/index.js:1:1)');
    };
    let failureResult;
    try {
      failureResult = await pay(order.orderNumber, {
        token, body: { outcome: 'success' }, idempotencyKey: 'internal-error-key'
      });
    } finally {
      paymentRepository.confirmPayment = originalConfirm;
    }

    assert.equal(failureResult.status, 500);
    assert.equal(failureResult.payload.success, false);
    assert.equal(failureResult.payload.error.message, 'Internal server error');
    assert.equal(failureResult.payload.error.stack, undefined);
    assert.equal(failureResult.payload.error.details, undefined);
    assert.equal(failureResult.text.includes('supersecret'), false);
    assert.equal(failureResult.text.includes('mongodb://'), false);
    assert.equal(failureResult.text.includes('node_modules'), false);

    // Durable pending attempt was not partially confirmed by the controller and
    // can still be completed cleanly with the same key and payload.
    const retry = await pay(order.orderNumber, {
      token, body: { outcome: 'success' }, idempotencyKey: 'internal-error-key'
    });
    assert.equal(retry.status, 200);
    assert.equal(retry.payload.data.status, 'simulated_paid');
    assert.equal(retry.payload.data.simulated, true);
    assert.notEqual(retry.payload.data.status, 'verified_success');
  });

  it('15. delegates all order, payment, and inventory writes to paymentRepository only', async () => {
    const { token } = await registerCustomer('delegation');
    const successOrder = await createOrder(token);
    const failureOrder = await createOrder(token);

    const originals = {
      createAttempt: paymentRepository.createAttempt,
      confirmPayment: paymentRepository.confirmPayment,
      failPayment: paymentRepository.failPayment,
      orderUpdate: orderRepository.update,
      release: inventoryRepository.release,
      commit: inventoryRepository.commit,
      reserve: inventoryRepository.reserve
    };
    const calls = [];
    paymentRepository.createAttempt = function (...args) {
      calls.push('paymentRepository.createAttempt');
      return originals.createAttempt.apply(this, args);
    };
    paymentRepository.confirmPayment = function (...args) {
      calls.push('paymentRepository.confirmPayment');
      return originals.confirmPayment.apply(this, args);
    };
    paymentRepository.failPayment = function (...args) {
      calls.push('paymentRepository.failPayment');
      return originals.failPayment.apply(this, args);
    };
    orderRepository.update = function (...args) {
      calls.push('orderRepository.update');
      return originals.orderUpdate.apply(this, args);
    };
    inventoryRepository.release = function (...args) {
      calls.push(`inventoryRepository.release <- ${(new Error().stack || '').split('\n')[2]?.trim()}`);
      return originals.release.apply(this, args);
    };
    inventoryRepository.commit = function (...args) {
      calls.push('inventoryRepository.commit');
      return originals.commit.apply(this, args);
    };
    inventoryRepository.reserve = function (...args) {
      calls.push('inventoryRepository.reserve');
      return originals.reserve.apply(this, args);
    };

    try {
      assert.equal((await pay(successOrder.orderNumber, {
        token, body: { outcome: 'success' }, idempotencyKey: 'delegation-key-001'
      })).status, 200);
      assert.equal((await pay(failureOrder.orderNumber, {
        token, body: { outcome: 'failure' }, idempotencyKey: 'delegation-key-002'
      })).status, 200);
    } finally {
      paymentRepository.createAttempt = originals.createAttempt;
      paymentRepository.confirmPayment = originals.confirmPayment;
      paymentRepository.failPayment = originals.failPayment;
      orderRepository.update = originals.orderUpdate;
      inventoryRepository.release = originals.release;
      inventoryRepository.commit = originals.commit;
      inventoryRepository.reserve = originals.reserve;
    }

    assert.equal(calls.filter((entry) => entry === 'paymentRepository.createAttempt').length, 2);
    assert.equal(calls.filter((entry) => entry === 'paymentRepository.confirmPayment').length, 1);
    assert.equal(calls.filter((entry) => entry === 'paymentRepository.failPayment').length, 1);
    assert.equal(calls.includes('orderRepository.update'), false);
    assert.equal(calls.includes('inventoryRepository.commit'), false);
    assert.equal(calls.includes('inventoryRepository.reserve'), false);
    for (const entry of calls.filter((item) => item.startsWith('inventoryRepository.release'))) {
      assert.equal(entry.includes('paymentRepository.js'), true, entry);
      assert.equal(entry.includes('orderController.js'), false, entry);
    }
    assert.equal(memoryStore.paymentIdempotency.size, 0);
  });
});
