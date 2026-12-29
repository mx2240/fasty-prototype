import assert from 'node:assert/strict';
import { after, before, afterEach, describe, it } from 'node:test';
import { randomUUID } from 'node:crypto';

process.env.NODE_ENV = 'test';
process.env.DB_MODE = 'mongodb';

let context;
let PaymentAttempt;
let Order;
let warehouseRepository;
let createMongoIntegrationContext;

const attemptIds = new Set();
const orderNumbers = new Set();

function unique(label) {
  return `mongo-${label}-${Date.now()}-${randomUUID().slice(0, 8)}`;
}

function attemptData(label, overrides = {}) {
  const attemptId = unique(`attempt-${label}`);
  const orderNumber = unique(`order-${label}`);
  attemptIds.add(attemptId);
  orderNumbers.add(orderNumber);
  return {
    attemptId,
    orderNumber,
    customerId: unique(`customer-${label}`),
    paymentMethod: 'momo_mtn_simulated',
    status: 'simulated_pending',
    paymentReference: unique(`reference-${label}`),
    idempotencyKey: unique(`key-${label}`),
    requestPayloadHash: unique(`hash-${label}`),
    amountGhs: 42.5,
    currency: 'GHS',
    isCurrent: true,
    ...overrides
  };
}

async function insertAttempt(label, overrides = {}) {
  return PaymentAttempt.create(attemptData(label, overrides));
}

async function assertDuplicate(promise, expectedKeyPattern) {
  await assert.rejects(promise, (error) => {
    assert.equal(error?.code, 11000);
    if (expectedKeyPattern) assert.deepEqual(error.keyPattern, expectedKeyPattern);
    return true;
  });
}

before(async () => {
  ({ createMongoIntegrationContext } = await import('./helper.js'));
  context = await createMongoIntegrationContext();
  ({ PaymentAttempt, Order } = context.models);
  ({ warehouseRepository } = await import('../../src/repositories/warehouseRepository.js'));
});

afterEach(async () => {
  if (!context) return;
  if (attemptIds.size) {
    await PaymentAttempt.deleteMany({ attemptId: { $in: [...attemptIds] } });
  }
  if (orderNumbers.size) {
    await Order.deleteMany({ orderNumber: { $in: [...orderNumbers] } });
  }
  attemptIds.clear();
  orderNumbers.clear();
});

after(async () => {
  if (context) await context.close();
});

describe('MongoDB PaymentAttempt unique indexes', () => {
  it('rejects duplicate attempt IDs', async () => {
    const first = await insertAttempt('duplicate-id');
    await assertDuplicate(PaymentAttempt.create({
      ...attemptData('duplicate-id-second'),
      attemptId: first.attemptId
    }));
  });

  it('rejects duplicate scoped idempotency tuples and accepts another scope', async () => {
    const first = await insertAttempt('idempotency-first');
    await assertDuplicate(PaymentAttempt.create({
      ...attemptData('idempotency-second'),
      orderNumber: first.orderNumber,
      customerId: first.customerId,
      idempotencyKey: first.idempotencyKey,
      isCurrent: false
    }), {
      orderNumber: 1,
      customerId: 1,
      idempotencyKey: 1
    });

    const differentOrder = await insertAttempt('idempotency-different-order', {
      customerId: first.customerId,
      idempotencyKey: first.idempotencyKey,
      isCurrent: false
    });
    assert.ok(differentOrder._id);

    const differentCustomer = await insertAttempt('idempotency-different-customer', {
      orderNumber: first.orderNumber,
      idempotencyKey: first.idempotencyKey,
      isCurrent: false
    });
    assert.ok(differentCustomer._id);
  });

  it('rejects duplicate non-empty payment references', async () => {
    const first = await insertAttempt('duplicate-reference');
    await assertDuplicate(PaymentAttempt.create({
      ...attemptData('duplicate-reference-second'),
      paymentReference: first.paymentReference
    }));
  });

  it('allows multiple non-current attempts but rejects duplicate current attempts', async () => {
    const first = await insertAttempt('current-first');
    await assertDuplicate(insertAttempt('current-second', { orderNumber: first.orderNumber }));

    const historical = await insertAttempt('historical', {
      orderNumber: first.orderNumber,
      status: 'simulated_failed',
      completedAt: new Date(),
      failureReason: 'declined',
      isCurrent: false,
      supersededAt: new Date(),
      supersededByAttemptId: first.attemptId
    });
    assert.ok(historical._id);
  });

  it('rejects query updates to every immutable identity field', async () => {
    const attempt = await insertAttempt('query-immutable');
    for (const field of ['attemptId', 'orderNumber', 'customerId']) {
      await assert.rejects(
        PaymentAttempt.updateOne(
          { _id: attempt._id },
          { $set: { [field]: unique(`replacement-${field}`) } }
        ).exec(),
        /PaymentAttempt identity and ownership fields are immutable/
      );
    }
    const persisted = await PaymentAttempt.findById(attempt._id).lean();
    assert.equal(persisted.attemptId, attempt.attemptId);
    assert.equal(persisted.orderNumber, attempt.orderNumber);
    assert.equal(persisted.customerId, attempt.customerId);
  });

  it('excludes missing, null, and empty idempotency/reference values from partial indexes', async () => {
    for (const [index, value] of ['missing', null, ''].entries()) {
      const first = attemptData(`excluded-${index}-first`, {
        paymentReference: unique(`excluded-reference-${index}-first`)
      });
      const second = attemptData(`excluded-${index}-second`, {
        paymentReference: unique(`excluded-reference-${index}-second`)
      });
      if (index === 0) {
        delete first.idempotencyKey;
        delete second.idempotencyKey;
      } else {
        first.idempotencyKey = value;
        second.idempotencyKey = value;
      }
      attemptIds.add(first.attemptId);
      attemptIds.add(second.attemptId);
      await PaymentAttempt.collection.insertOne(first);
      await PaymentAttempt.collection.insertOne(second);
    }

    for (const [index, value] of ['missing', null, ''].entries()) {
      const first = attemptData(`excluded-reference-${index}-first`);
      const second = attemptData(`excluded-reference-${index}-second`);
      if (index === 0) {
        delete first.paymentReference;
        delete second.paymentReference;
      } else {
        first.paymentReference = value;
        second.paymentReference = value;
      }
      attemptIds.add(first.attemptId);
      attemptIds.add(second.attemptId);
      await PaymentAttempt.collection.insertOne(first);
      await PaymentAttempt.collection.insertOne(second);
    }
  });
});

describe('MongoDB legacy and warehouse compatibility', () => {
  it('reads a complete legacy order without Stage 3.1 fields', async () => {
    const orderNumber = unique('legacy-order');
    orderNumbers.add(orderNumber);
    const legacy = await Order.collection.insertOne({
      orderNumber,
      customerId: unique('legacy-customer'),
      customerName: 'Legacy Customer',
      customerPhone: '000-000-0000',
      fulfilmentMethod: 'delivery',
      items: [],
      subtotalGhs: 0,
      deliveryFeeGhs: 0,
      totalGhs: 0,
      status: 'placed',
      payment: {
        method: 'momo_mtn_simulated',
        status: 'simulated_paid',
        reference: 'SIM-LEGACY',
        simulated: true
      },
      warehouse: { stage: 'new' },
      createdAt: new Date(),
      updatedAt: new Date()
    });
    const persisted = await Order.findOne({ _id: legacy.insertedId }).lean();
    assert.equal(persisted.payment.currentAttemptId, undefined);
    assert.equal(persisted.inventoryReservation, undefined);
    assert.equal(persisted.status, 'placed');
  });

  it('excludes payment_failed orders from the incoming warehouse queue', async () => {
    const orderNumber = unique('failed-payment-order');
    orderNumbers.add(orderNumber);
    await Order.create({
      orderNumber,
      customerId: unique('failed-payment-customer'),
      customerName: 'Failed Payment',
      customerPhone: '000-000-0000',
      fulfilmentMethod: 'delivery',
      items: [],
      subtotalGhs: 0,
      deliveryFeeGhs: 0,
      totalGhs: 0,
      status: 'payment_failed'
    });
    const incoming = await warehouseRepository.listOrders({ queue: 'incoming' });
    assert.equal(incoming.some((order) => order.orderNumber === orderNumber), false);
  });
});
