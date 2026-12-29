import assert from 'node:assert/strict';
import { after, before, afterEach, describe, it } from 'node:test';
import { randomUUID } from 'node:crypto';

process.env.NODE_ENV = 'test';
process.env.DB_MODE = 'mongodb';

let context;
let Order;
let Product;
let paymentRepository;
const orderNumbers = new Set();
const productIds = new Set();

function unique(label) {
  return `repo-${label}-${Date.now()}-${randomUUID().slice(0, 8)}`;
}

async function makeOrder({ productCount = 1 } = {}) {
  const products = [];
  for (let index = 0; index < productCount; index += 1) {
    const product = await Product.create({
      name: unique(`product-${index}`),
      slug: unique(`slug-${index}`).toLowerCase(),
      category: 'integration',
      unit: 'item',
      priceGhs: 10,
      stock: 20,
      reserved: 2
    });
    products.push(product);
    productIds.add(product._id);
  }
  const orderNumber = unique('order');
  orderNumbers.add(orderNumber);
  const order = await Order.create({
    orderNumber,
    customerId: unique('customer'),
    customerName: 'Integration Customer',
    customerPhone: '0000000000',
    fulfilmentMethod: 'delivery',
    items: products.map((product) => ({
      productId: String(product._id),
      name: product.name,
      quantity: 2,
      unitPriceGhs: 10,
      lineTotalGhs: 20
    })),
    subtotalGhs: productCount * 20,
    deliveryFeeGhs: 0,
    totalGhs: productCount * 20,
    status: 'payment_pending',
    payment: {
      method: 'momo_mtn_simulated',
      status: 'simulated_pending',
      reference: '',
      simulated: true
    },
    inventoryReservation: { state: 'reserved' }
  });
  return { order, products };
}

before(async () => {
  context = await import('./helper.js').then(({ createMongoIntegrationContext }) => (
    createMongoIntegrationContext()
  ));
  ({ Order, Product } = context.models);
  ({ paymentRepository } = await import('../../src/repositories/paymentRepository.js'));
});

afterEach(async () => {
  if (orderNumbers.size) await Order.deleteMany({ orderNumber: { $in: [...orderNumbers] } });
  if (productIds.size) await Product.deleteMany({ _id: { $in: [...productIds] } });
  orderNumbers.clear();
  productIds.clear();
});

after(async () => {
  if (context) await context.close();
});

describe('MongoDB payment repository operations', () => {
  it('matches memory idempotency and ownership behavior', async () => {
    const { order } = await makeOrder();
    const input = {
      orderNumber: order.orderNumber,
      customerId: order.customerId,
      paymentMethod: 'momo_mtn_simulated',
      amountGhs: order.totalGhs,
      currency: 'GHS',
      requestPayloadHash: 'mongo-payload',
      idempotencyKey: 'mongo-idempotency-key'
    };
    const first = await paymentRepository.createAttempt({ ...input, attemptId: unique('attempt') });
    const replay = await paymentRepository.createAttempt({ ...input, attemptId: unique('other-attempt') });
    assert.equal(replay.attemptId, first.attemptId);
    assert.equal((await paymentRepository.findByAttemptId(first.attemptId, {
      customerId: unique('wrong-customer')
    })), null);
    await assert.rejects(
      paymentRepository.createAttempt({
        ...input, attemptId: unique('mismatch'), requestPayloadHash: 'different'
      }),
      (error) => error.code === 'IDEMPOTENCY_PAYLOAD_MISMATCH'
    );
  });

  it('confirms atomically without changing stock and releases atomically on failure', async () => {
    const success = await makeOrder();
    const successAttempt = await paymentRepository.createAttempt({
      orderNumber: success.order.orderNumber,
      customerId: success.order.customerId,
      paymentMethod: 'momo_mtn_simulated',
      amountGhs: success.order.totalGhs,
      requestPayloadHash: 'success-payload',
      idempotencyKey: unique('success-key'),
      attemptId: unique('success-attempt')
    });
    const beforeStock = (await Product.findById(success.products[0]._id)).stock;
    await paymentRepository.confirmPayment({
      orderNumber: success.order.orderNumber,
      customerId: success.order.customerId,
      attemptId: successAttempt.attemptId,
      expectedStateVersion: 0
    });
    assert.equal((await Product.findById(success.products[0]._id)).stock, beforeStock);

    const failure = await makeOrder({ productCount: 2 });
    const failureAttempt = await paymentRepository.createAttempt({
      orderNumber: failure.order.orderNumber,
      customerId: failure.order.customerId,
      paymentMethod: 'momo_mtn_simulated',
      amountGhs: failure.order.totalGhs,
      requestPayloadHash: 'failure-payload',
      idempotencyKey: unique('failure-key'),
      attemptId: unique('failure-attempt')
    });
    await paymentRepository.failPayment({
      orderNumber: failure.order.orderNumber,
      customerId: failure.order.customerId,
      attemptId: failureAttempt.attemptId,
      expectedStateVersion: 0
    });
    const released = await Product.find({ _id: { $in: failure.products.map((item) => item._id) } }).lean();
    assert.deepEqual(released.map((item) => item.reserved).sort(), [0, 0]);
  });
});
