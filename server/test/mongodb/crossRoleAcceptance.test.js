import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { createApp } from '../../src/app.js';
import { createMongoIntegrationContext } from './helper.js';

let context;
let server;
let baseUrl;

async function request(path, { method = 'GET', body, token, idempotencyKey } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers['x-auth-token'] = token;
  if (idempotencyKey) headers['idempotency-key'] = idempotencyKey;
  const response = await fetch(`${baseUrl}/api/v1${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await response.text();
  let payload;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = null;
  }
  return { status: response.status, payload, text, headers: response.headers };
}

async function demoLogin(email) {
  const result = await request('/auth/demo-login', { method: 'POST', body: { email } });
  assert.equal(result.status, 200);
  return result.payload.data.demoToken;
}

async function registerCustomer(label) {
  const email = `mongo-accept-${label}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`;
  const password = 'MongoAcceptance123!';
  const registered = await request('/auth/register', {
    method: 'POST',
    body: { name: `Mongo ${label}`, email, password, phone: '0200000000', area: 'Kumasi' }
  });
  assert.equal(registered.status, 201);
  const login = await request('/auth/login', { method: 'POST', body: { email, password } });
  assert.equal(login.status, 200);
  return login.payload.data.token;
}

before(async () => {
  context = await createMongoIntegrationContext();
  server = createApp().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (context) await context.close();
});

beforeEach(async () => {
  if (context) {
    await context.models.Order.deleteMany({ customerId: { $regex: /^usr-/ } });
  }
});

describe('MongoDB Stage 3.6B cross-role parity', () => {
  it('moves a real MongoDB prepaid order through payment, warehouse, admin and rider', async () => {
    const customerToken = await registerCustomer('cross');
    const strangerToken = await registerCustomer('stranger');

    const item = await context.models.Product.findOne({ id: 'prd-plantain' }).lean();
    assert.ok(item);

    const checkout = await request('/orders/prepaid', {
      method: 'POST', token: customerToken, idempotencyKey: 'mongo-cross-checkout-001',
      body: {
        customerName: 'Mongo Acceptance Customer', customerPhone: '0200000000',
        fulfilmentMethod: 'delivery', deliveryArea: 'Adum, Kumasi', deliveryAddress: 'Mongo Acceptance Street',
        paymentMethod: 'momo_mtn_simulated',
        items: [{ productId: 'prd-plantain', quantity: 1 }]
      }
    });
    assert.equal(checkout.status, 201);
    const orderNumber = checkout.payload.data.orderNumber;
    assert.equal(checkout.payload.data.status, 'payment_pending');

    const replay = await request('/orders/prepaid', {
      method: 'POST', token: customerToken, idempotencyKey: 'mongo-cross-checkout-001',
      body: {
        customerName: 'Mongo Acceptance Customer', customerPhone: '0200000000',
        fulfilmentMethod: 'delivery', deliveryArea: 'Adum, Kumasi', deliveryAddress: 'Mongo Acceptance Street',
        paymentMethod: 'momo_mtn_simulated',
        items: [{ productId: 'prd-plantain', quantity: 1 }]
      }
    });
    assert.equal(replay.status, 200);
    assert.equal(replay.payload.data.orderNumber, orderNumber);

    const storedReservation = await context.models.Order.findOne({ orderNumber }).lean();
    assert.equal(storedReservation.inventoryReservation.state, 'reserved');
    assert.equal((await context.models.Product.findById(item._id).lean()).reserved >= 1, true);

    const payment = await request(`/orders/${orderNumber}/payment`, {
      method: 'POST', token: customerToken, idempotencyKey: 'mongo-cross-payment-001',
      body: { outcome: 'success', paymentMethod: 'momo_mtn_simulated', expectedStateVersion: 0 }
    });
    assert.equal(payment.status, 200);
    assert.equal(payment.payload.data.status, 'simulated_paid');

    assert.equal((await request(`/orders/${orderNumber}`, { token: strangerToken })).status, 403);
    assert.equal((await request(`/orders/${orderNumber}/payment`, { token: strangerToken })).status, 403);

    const warehouse = await demoLogin('warehouse.demo@fasty.example');
    assert.equal((await request('/warehouse/orders', { token: warehouse })).status, 200);
    assert.equal((await request(`/warehouse/orders/${orderNumber}/claim`, { method: 'POST', token: warehouse })).status, 200);
    assert.equal((await request(`/warehouse/orders/${orderNumber}/pick/prd-plantain`, {
      method: 'POST', token: warehouse, body: { quantity: 1 }
    })).status, 200);
    assert.equal((await request(`/warehouse/orders/${orderNumber}/finish-picking`, { method: 'POST', token: warehouse })).status, 200);
    assert.equal((await request(`/warehouse/orders/${orderNumber}/start-packing`, { method: 'POST', token: warehouse })).status, 200);

    const bagResult = await request(`/warehouse/orders/${orderNumber}/bags`, { method: 'POST', token: warehouse });
    assert.equal(bagResult.status, 201);
    const bag = bagResult.payload.data.warehouse.bags[0];

    assert.equal((await request(`/warehouse/orders/${orderNumber}/bags/${bag.bagId}/items`, {
      method: 'POST', token: warehouse,
      body: { productId: 'prd-plantain', quantity: 1 }
    })).status, 200);
    assert.equal((await request('/warehouse/qr/verify', {
      method: 'POST', token: warehouse,
      body: { orderNumber, reference: bag.qrReference }
    })).status, 200);
    assert.equal((await request(`/warehouse/orders/${orderNumber}/bags/${bag.bagId}/pack`, { method: 'POST', token: warehouse })).status, 200);
    assert.equal((await request(`/warehouse/orders/${orderNumber}/ready`, { method: 'POST', token: warehouse })).status, 200);
    assert.equal((await request(`/warehouse/orders/${orderNumber}/handover`, { method: 'POST', token: warehouse })).status, 200);

    const admin = await demoLogin('admin.demo@fasty.example');
    const adminOrder = await request(`/admin/orders/${orderNumber}`, { token: admin });
    assert.equal(adminOrder.status, 200);
    assert.equal(adminOrder.payload.data.payment.status, 'simulated_paid');

    const assignment = await request(`/admin/deliveries/${orderNumber}/assign`, {
      method: 'POST', token: admin, body: { riderId: 'usr-rider' }
    });
    assert.equal(assignment.status, 200);

    const dashboard = await request('/admin/dashboard', { token: admin });
    assert.equal(dashboard.status, 200);
    assert.ok(dashboard.payload.data.recentOrders.some((order) => order.orderNumber === orderNumber));

    const rider = await demoLogin('rider.demo@fasty.example');
    assert.ok((await request('/rider/deliveries', { token: rider })).payload.data.some((item) => item.orderNumber === orderNumber));

    assert.equal((await request(`/rider/deliveries/${orderNumber}/verify-qr`, {
      method: 'POST', token: rider, body: { reference: bag.qrReference }
    })).status, 200);

    assert.equal((await request(`/rider/deliveries/${orderNumber}/collect`, {
      method: 'POST', token: rider,
      body: { bagIds: ['not-the-real-bag'] }
    })).status, 409);

    const collected = await request(`/rider/deliveries/${orderNumber}/collect`, {
      method: 'POST', token: rider, body: { bagIds: [bag.bagId] }
    });
    assert.equal(collected.status, 200);

    const adminDeliveries = await request('/admin/deliveries', { token: admin });
    const record = adminDeliveries.payload.data.find((item) => item.orderNumber === orderNumber);
    assert.ok(record?.rider?.deliveryPin);

    assert.equal((await request(`/rider/deliveries/${orderNumber}/deliver`, {
      method: 'POST', token: rider, body: { pin: '000000' }
    })).status, 400);

    const delivered = await request(`/rider/deliveries/${orderNumber}/deliver`, {
      method: 'POST', token: rider, body: { pin: record.rider.deliveryPin }
    });
    assert.equal(delivered.status, 200);

    const mongoOrder = await context.models.Order.findOne({ orderNumber }).lean();
    assert.equal(mongoOrder.status, 'delivered');
    assert.equal(mongoOrder.inventoryReservation.state, 'committed');
    assert.equal((await context.models.Product.findById(item._id).lean()).reserved, 0);

    const duplicate = await request(`/rider/deliveries/${orderNumber}/deliver`, {
      method: 'POST', token: rider, body: { pin: record.rider.deliveryPin }
    });
    assert.equal([200, 409].includes(duplicate.status), true);

    const history = await request('/orders/me', { token: customerToken });
    assert.equal(history.status, 200);
    assert.ok(history.payload.data.some((order) => order.orderNumber === orderNumber));
  });

  it('covers MongoDB payment failure, duplicate checkout, cancellation approval and stale state', async () => {
    const customerToken = await registerCustomer('failure');
    const strangerToken = await registerCustomer('failure-stranger');

    const base = {
      customerName: 'Mongo Failure Customer', customerPhone: '0200000000',
      fulfilmentMethod: 'delivery', deliveryArea: 'Adum, Kumasi', deliveryAddress: 'Mongo Failure Street',
      paymentMethod: 'momo_mtn_simulated', items: [{ productId: 'prd-plantain', quantity: 1 }]
    };

    const outOfStockProduct = await context.models.Product.findOne({ id: 'prd-plantain' }).lean();
    await context.models.Product.updateOne({ _id: outOfStockProduct._id }, { $set: { stock: 0 } });
    const out = await request('/orders/prepaid', {
      method: 'POST', token: customerToken, idempotencyKey: 'mongo-out-stock-001', body: base
    });
    assert.equal(out.status, 400);
    await context.models.Product.updateOne({ _id: outOfStockProduct._id }, { $set: { stock: 100 } });

    const checkout = await request('/orders/prepaid', {
      method: 'POST', token: customerToken, idempotencyKey: 'mongo-failure-checkout-001', body: base
    });
    assert.equal(checkout.status, 201);
    const replay = await request('/orders/prepaid', {
      method: 'POST', token: customerToken, idempotencyKey: 'mongo-failure-checkout-001', body: base
    });
    assert.equal(replay.status, 200);

    const orderNumber = checkout.payload.data.orderNumber;
    assert.equal((await request(`/orders/${orderNumber}`, { token: strangerToken })).status, 403);

    const stale = await request(`/orders/${orderNumber}/payment`, {
      method: 'POST', token: customerToken, idempotencyKey: 'mongo-failure-stale-key',
      body: { outcome: 'success', paymentMethod: 'momo_mtn_simulated', expectedStateVersion: 99 }
    });
    assert.equal(stale.status, 409);

    const failed = await request(`/orders/${orderNumber}/payment`, {
      method: 'POST', token: customerToken, idempotencyKey: 'mongo-failure-pay-001',
      body: { outcome: 'failure', paymentMethod: 'momo_mtn_simulated' }
    });
    assert.equal(failed.status, 200);

    const failedStored = await context.models.Order.findOne({ orderNumber }).lean();
    assert.equal(failedStored.status, 'payment_failed');
    assert.equal(failedStored.inventoryReservation.state, 'released');

    const cancelOrder = await request('/orders/prepaid', {
      method: 'POST', token: customerToken, idempotencyKey: 'mongo-cancel-checkout-001', body: base
    });
    assert.equal(cancelOrder.status, 201);
    const cancelNumber = cancelOrder.payload.data.orderNumber;

    assert.equal((await request(`/orders/${cancelNumber}/cancel`, {
      method: 'POST', token: customerToken,
      body: { reason: 'changed_mind', note: 'Mongo acceptance cancellation' }
    })).status, 200);

    const admin = await demoLogin('admin.demo@fasty.example');
    const decisions = await Promise.all([
      request(`/admin/orders/${cancelNumber}/cancellation`, {
        method: 'POST', token: admin,
        body: { decision: 'approve', note: 'First decision' }
      }),
      request(`/admin/orders/${cancelNumber}/cancellation`, {
        method: 'POST', token: admin,
        body: { decision: 'approve', note: 'Concurrent decision' }
      })
    ]);
    assert.equal(decisions.filter((item) => item.status === 200).length, 1);

    const storedCancel = await context.models.Order.findOne({ orderNumber: cancelNumber }).lean();
    assert.equal(storedCancel.status, 'cancelled');
    assert.equal(storedCancel.inventoryReservation.state, 'released');
  });

  it('reports known MongoDB payment and fulfilment states through the dashboard', async () => {
    const customerToken = await registerCustomer('report');
    const admin = await demoLogin('admin.demo@fasty.example');

    const make = async (key, outcome) => {
      const result = await request('/orders/prepaid', {
        method: 'POST', token: customerToken, idempotencyKey: key,
        body: {
          customerName: 'Mongo Report Customer', customerPhone: '0200000000',
          fulfilmentMethod: 'delivery', deliveryArea: 'Adum, Kumasi', deliveryAddress: 'Mongo Report Street',
          paymentMethod: 'momo_mtn_simulated', items: [{ productId: 'prd-plantain', quantity: 1 }]
        }
      });
      assert.equal(result.status, 201);
      if (outcome) {
        await request(`/orders/${result.payload.data.orderNumber}/payment`, {
          method: 'POST', token: customerToken,
          idempotencyKey: `${key}-payment`,
          body: { outcome, paymentMethod: 'momo_mtn_simulated' }
        });
      }
      return result.payload.data;
    };

    const pending = await make('mongo-report-pending-001');
    const failed = await make('mongo-report-failed-001', 'failure');
    const paid = await make('mongo-report-paid-001', 'success');

    const cancelled = await make('mongo-report-cancelled-001', null);
    await request(`/orders/${cancelled.orderNumber}/cancel`, {
      method: 'POST', token: customerToken,
      body: { reason: 'changed_mind', note: 'Mongo report fixture' }
    });
    await request(`/admin/orders/${cancelled.orderNumber}/cancellation`, {
      method: 'POST', token: admin,
      body: { decision: 'approve', note: 'Mongo report fixture' }
    });

    const dashboard = await request('/admin/dashboard', { token: admin });
    assert.equal(dashboard.status, 200);
    const stats = dashboard.payload.data;

    assert.equal(stats.statusBreakdown.payment_pending >= 1, true);
    assert.equal(stats.cancelled >= 1, true);
    assert.equal(stats.revenue >= paid.totalGhs, true);
    assert.ok(stats.recentOrders.some((order) => order.orderNumber === pending.orderNumber));
  });
});
