import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { memoryStore } from '../src/repositories/memoryStore.js';
import { paymentRepository } from '../src/repositories/paymentRepository.js';
import { orderRepository } from '../src/repositories/orderRepository.js';

const customerId = 'payment-test-customer';
const otherCustomerId = 'other-payment-customer';

function makeOrder(overrides = {}) {
  const order = {
    orderNumber: `PAY-ORDER-${Date.now()}-${Math.random()}`,
    customerId,
    customerName: 'Payment Customer',
    customerPhone: '0000000000',
    fulfilmentMethod: 'delivery',
    items: [{ productId: 'payment-product', name: 'Payment Product', quantity: 2 }],
    subtotalGhs: 20,
    deliveryFeeGhs: 0,
    totalGhs: 20,
    status: 'placed',
    stateVersion: 0,
    payment: { method: 'simulated', status: 'simulated_pending', reference: '' },
    inventoryReservation: { state: 'reserved' },
    ...overrides
  };
  memoryStore.orders.unshift({ ...order, id: order.orderNumber });
  return order;
}

function attemptInput(order, overrides = {}) {
  return {
    orderNumber: order.orderNumber,
    customerId,
    paymentMethod: 'momo_mtn_simulated',
    amountGhs: order.totalGhs,
    currency: 'GHS',
    requestPayloadHash: 'payload-hash',
    idempotencyKey: `key-${Math.random()}`,
    ...overrides
  };
}

beforeEach(() => {
  memoryStore.reset();
});

describe('payment repository memory parity', () => {
  it('creates, retrieves and scopes attempts to the owning customer', async () => {
    const order = makeOrder();
    const attempt = await paymentRepository.createAttempt(attemptInput(order));
    assert.equal(attempt.orderNumber, order.orderNumber);
    assert.equal((await paymentRepository.findByAttemptId(attempt.attemptId, { customerId })).attemptId, attempt.attemptId);
    assert.equal(await paymentRepository.findByAttemptId(attempt.attemptId, { customerId: otherCustomerId }), null);
    assert.equal((await paymentRepository.findByOrderNumberAndCustomer(order.orderNumber, customerId)).length, 1);
    await assert.rejects(
      paymentRepository.createAttempt(attemptInput(order, { customerId: otherCustomerId })),
      (error) => error.statusCode === 403
    );
  });

  it('replays an idempotent request and rejects a payload mismatch', async () => {
    const order = makeOrder();
    const input = attemptInput(order, { idempotencyKey: 'same-key', attemptId: 'first-attempt' });
    const first = await paymentRepository.createAttempt(input);
    const replay = await paymentRepository.createAttempt({ ...input, attemptId: 'different-attempt' });
    assert.equal(replay.attemptId, first.attemptId);
    await assert.rejects(
      paymentRepository.createAttempt({ ...input, requestPayloadHash: 'different-hash' }),
      (error) => error.code === 'IDEMPOTENCY_PAYLOAD_MISMATCH'
    );
  });

  it('serializes concurrent creation with the same idempotency key', async () => {
    const order = makeOrder();
    const input = attemptInput(order, { idempotencyKey: 'concurrent-key' });
    const results = await Promise.all([
      paymentRepository.createAttempt({ ...input, attemptId: 'attempt-a' }),
      paymentRepository.createAttempt({ ...input, attemptId: 'attempt-b' })
    ]);
    assert.equal(results[0].attemptId, results[1].attemptId);
    assert.equal(memoryStore.paymentAttempts.length, 1);
  });

  it('supersedes a pending current attempt and rejects stale claims', async () => {
    const order = makeOrder();
    const old = await paymentRepository.createAttempt(attemptInput(order, {
      attemptId: 'old-attempt', idempotencyKey: 'old-key'
    }));
    const next = await paymentRepository.createAttempt(attemptInput(order, {
      attemptId: 'next-attempt', idempotencyKey: 'next-key'
    }));
    assert.equal((await paymentRepository.findCurrentAttempt(order.orderNumber, customerId)).attemptId, next.attemptId);
    assert.equal(memoryStore.paymentAttempts.find((item) => item.attemptId === old.attemptId).isCurrent, false);
    await assert.rejects(
      paymentRepository.claimCurrentAttempt({
        orderNumber: order.orderNumber, customerId, attemptId: old.attemptId
      }),
      (error) => error.code === 'STALE_ATTEMPT'
    );
  });

  it('confirms only one competing request and leaves stock unchanged', async () => {
    const order = makeOrder();
    const product = memoryStore.products.find((item) => item.id === 'payment-product')
      || { id: 'payment-product', name: 'Payment Product', stock: 10, reserved: 2 };
    product.id = 'payment-product';
    product.stock = 10;
    product.reserved = 2;
    if (!memoryStore.products.includes(product)) memoryStore.products.push(product);
    const attempt = await paymentRepository.createAttempt(attemptInput(order, { attemptId: 'confirm-attempt' }));
    const results = await Promise.allSettled([
      paymentRepository.confirmPayment({
        orderNumber: order.orderNumber, customerId, attemptId: attempt.attemptId, expectedStateVersion: 0
      }),
      paymentRepository.confirmPayment({
        orderNumber: order.orderNumber, customerId, attemptId: attempt.attemptId, expectedStateVersion: 0
      })
    ]);
    assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
    assert.equal(results.filter((result) => result.status === 'rejected').length, 1);
    assert.equal(results.find((result) => result.status === 'rejected').reason.code, 'STALE_ATTEMPT');
    assert.equal(memoryStore.products.find((item) => item.id === 'payment-product').stock, 10);
    assert.equal(memoryStore.orders.find((item) => item.orderNumber === order.orderNumber).status, 'confirmed');
  });

  it('serializes confirmation against cancellation', async () => {
    const order = makeOrder();
    const attempt = await paymentRepository.createAttempt(attemptInput(order, { attemptId: 'race-attempt' }));
    const [payment, cancellation] = await Promise.allSettled([
      paymentRepository.confirmPayment({
        orderNumber: order.orderNumber, customerId, attemptId: attempt.attemptId, expectedStateVersion: 0
      }),
      orderRepository.requestCancellationSnapshot({
        orderNumber: order.orderNumber, requestedBy: customerId, requestedAt: new Date(),
        reason: 'changed mind', note: ''
      })
    ]);
    const persisted = memoryStore.orders.find((item) => item.orderNumber === order.orderNumber);
    assert.notEqual(persisted.status === 'confirmed' && persisted.cancellation?.status === 'pending', true);
    assert.equal(payment.status === 'fulfilled' || cancellation.status === 'fulfilled', true);
  });

  it('releases all products atomically and rolls back when one release fails', async () => {
    const order = makeOrder({
      items: [
        { productId: 'release-one', name: 'One', quantity: 1 },
        { productId: 'release-two', name: 'Two', quantity: 2 }
      ]
    });
    memoryStore.products.push(
      { id: 'release-one', name: 'One', stock: 5, reserved: 1 },
      { id: 'release-two', name: 'Two', stock: 5, reserved: 1 }
    );
    const attempt = await paymentRepository.createAttempt(attemptInput(order, { attemptId: 'failure-attempt' }));
    await assert.rejects(
      paymentRepository.failPayment({
        orderNumber: order.orderNumber, customerId, attemptId: attempt.attemptId, expectedStateVersion: 0
      }),
      (error) => error.code === 'INSUFFICIENT_RESERVED_STOCK'
    );
    assert.equal(memoryStore.products.find((item) => item.id === 'release-one').reserved, 1);
    assert.equal(memoryStore.orders.find((item) => item.orderNumber === order.orderNumber).status, 'placed');
    assert.equal(memoryStore.paymentAttempts.find((item) => item.attemptId === attempt.attemptId).status, 'simulated_pending');
  });

  it('rejects unknown legacy reservations and cancellation-pending orders', async () => {
    const unknown = makeOrder({ inventoryReservation: undefined });
    const unknownAttempt = await paymentRepository.createAttempt(attemptInput(unknown, { attemptId: 'unknown-reservation' }));
    await assert.rejects(
      paymentRepository.confirmPayment({
        orderNumber: unknown.orderNumber, customerId, attemptId: unknownAttempt.attemptId, expectedStateVersion: 0
      }),
      (error) => error.code === 'RESERVATION_UNAVAILABLE'
    );
    const pending = makeOrder({
      cancellation: { status: 'pending' },
      status: 'cancellation_requested'
    });
    const pendingAttempt = await paymentRepository.createAttempt(attemptInput(pending, { attemptId: 'cancel-pending' }));
    await assert.rejects(
      paymentRepository.confirmPayment({
        orderNumber: pending.orderNumber, customerId, attemptId: pendingAttempt.attemptId, expectedStateVersion: 0
      }),
      (error) => error.code === 'CANCELLATION_PENDING'
    );
  });
});
