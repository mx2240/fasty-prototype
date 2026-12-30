import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { createApp } from '../src/app.js';
import { memoryStore } from '../src/repositories/memoryStore.js';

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
  return { status: response.status, payload: await response.json() };
}

async function demoLogin(email) {
  const result = await request('/auth/demo-login', {
    method: 'POST',
    body: { email }
  });
  assert.equal(result.status, 200);
  return result.payload.data.demoToken;
}

async function registerCustomer(suffix) {
  const email = `acceptance-${suffix}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`;
  const password = 'Acceptance123!';
  const registered = await request('/auth/register', {
    method: 'POST',
    body: { name: `Acceptance ${suffix}`, email, password, phone: '0200000000', area: 'Kumasi' }
  });
  assert.equal(registered.status, 201);
  const loggedIn = await request('/auth/login', {
    method: 'POST',
    body: { email, password }
  });
  assert.equal(loggedIn.status, 200);
  return {
    token: loggedIn.payload.data.token,
    user: loggedIn.payload.data.user,
    email
  };
}

async function prepaidOrder(token, { quantity = 1, idempotencyKey = `accept-checkout-${Date.now()}-${Math.random()}`, promoCode } = {}) {
  const body = {
    customerName: 'Acceptance Customer',
    customerPhone: '0200000000',
    fulfilmentMethod: 'delivery',
    deliveryArea: 'Adum, Kumasi',
    deliveryAddress: 'Acceptance Street',
    paymentMethod: 'momo_mtn_simulated',
    items: [{ productId: 'prd-plantain', quantity }]
  };
  if (promoCode) body.promoCode = promoCode;
  return request('/orders/prepaid', {
    method: 'POST',
    token,
    idempotencyKey,
    body
  });
}

before(async () => {
  server = createApp().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => memoryStore.reset());

describe('Stage 3.6B cross-role HTTP acceptance', () => {
  it('moves one prepaid real-auth customer order through payment, warehouse, admin and rider', async () => {
    const customer = await registerCustomer('primary');
    const stranger = await registerCustomer('stranger');

    const catalog = await request('/catalog');
    assert.equal(catalog.status, 200);
    assert.ok(catalog.payload.data.some((product) => product.id === 'prd-plantain'));

    const checkoutKey = 'cross-role-main-001';
    const checkout = await prepaidOrder(customer.token, { quantity: 1, idempotencyKey: checkoutKey });
    assert.equal(checkout.status, 201);
    const orderNumber = checkout.payload.data.orderNumber;

    assert.equal(checkout.payload.data.status, 'payment_pending');
    assert.equal(checkout.payload.data.inventoryReservation?.state, 'reserved');
    const reservedProduct = memoryStore.products.find((product) => product.id === 'prd-plantain');
    assert.equal(reservedProduct.reserved >= 1, true);

    const replayCheckout = await prepaidOrder(customer.token, { quantity: 1, idempotencyKey: checkoutKey });
    assert.equal(replayCheckout.status, 200);
    assert.equal(replayCheckout.payload.data.orderNumber, orderNumber);
    assert.equal(reservedProduct.reserved, 1);

    const payment = await request(`/orders/${orderNumber}/payment`, {
      method: 'POST',
      token: customer.token,
      idempotencyKey: 'cross-role-pay-001',
      body: { outcome: 'success', paymentMethod: 'momo_mtn_simulated', expectedStateVersion: 0 }
    });
    assert.equal(payment.status, 200);
    assert.equal(payment.payload.data.status, 'simulated_paid');

    const history = await request('/orders/me', { token: customer.token });
    assert.equal(history.status, 200);
    assert.ok(history.payload.data.some((order) => order.orderNumber === orderNumber));

    assert.equal((await request(`/orders/${orderNumber}`, { token: stranger.token })).status, 403);
    assert.equal((await request(`/orders/${orderNumber}/payment`, { token: stranger.token })).status, 403);

    const warehouse = await demoLogin('warehouse.demo@fasty.example');
    const incoming = await request('/warehouse/orders', { token: warehouse });
    assert.equal(incoming.status, 200);
    assert.ok(incoming.payload.data.some((order) => order.orderNumber === orderNumber));

    assert.equal((await request(`/warehouse/orders/${orderNumber}/claim`, { method: 'POST', token: warehouse })).status, 200);
    assert.equal((await request(`/warehouse/orders/${orderNumber}/pick/prd-plantain`, {
      method: 'POST', token: warehouse, body: { quantity: 1 }
    })).status, 200);
    assert.equal((await request(`/warehouse/orders/${orderNumber}/finish-picking`, { method: 'POST', token: warehouse })).status, 200);

    const detailAfterPicking = await request(`/warehouse/orders/${orderNumber}`, { token: warehouse });
    assert.equal(detailAfterPicking.status, 200);
    const warehouseDetail = detailAfterPicking.payload.data.warehouse;
    assert.equal(warehouseDetail.stage, 'picked');
    assert.equal(warehouseDetail.claimedBy, 'usr-warehouse');

    assert.equal((await request(`/warehouse/orders/${orderNumber}/start-packing`, { method: 'POST', token: warehouse })).status, 200);
    const bags = await request(`/warehouse/orders/${orderNumber}/bags`, { method: 'POST', token: warehouse });
    assert.equal(bags.status, 201);
    const bag = bags.payload.data.warehouse.bags[0];

    assert.equal((await request(`/warehouse/orders/${orderNumber}/bags/${bag.bagId}/items`, {
      method: 'POST', token: warehouse,
      body: { productId: 'prd-plantain', quantity: 1 }
    })).status, 200);

    assert.equal((await request(`/warehouse/orders/${orderNumber}/bags/${bag.bagId}/pack`, { method: 'POST', token: warehouse })).status, 200);
    assert.equal((await request(`/warehouse/orders/${orderNumber}/ready`, { method: 'POST', token: warehouse })).status, 200);

    const warehouseQr = await request('/warehouse/qr/verify', {
      method: 'POST', token: warehouse,
      body: { orderNumber, reference: bag.qrReference }
    });
    assert.equal(warehouseQr.status, 200);

    assert.equal((await request(`/warehouse/orders/${orderNumber}/handover`, { method: 'POST', token: warehouse })).status, 200);

    const admin = await demoLogin('admin.demo@fasty.example');
    const adminOrder = await request(`/admin/orders/${orderNumber}`, { token: admin });
    assert.equal(adminOrder.status, 200);
    assert.equal(adminOrder.payload.data.payment.status, 'simulated_paid');

    const assignment = await request(`/admin/deliveries/${orderNumber}/assign`, {
      method: 'POST', token: admin, body: { riderId: 'usr-rider' }
    });
    assert.equal(assignment.status, 200);

    const audit = await request('/admin/deliveries', { token: admin });
    assert.equal(audit.status, 200);
    const delivery = audit.payload.data.find((item) => item.orderNumber === orderNumber);
    assert.ok(delivery);
    assert.equal(delivery.rider.riderId, 'usr-rider');
    assert.ok(delivery.rider.assignedAt);

    const dashboard = await request('/admin/dashboard', { token: admin });
    assert.equal(dashboard.status, 200);
    assert.equal(dashboard.payload.data.totalOrders >= 1, true);
    assert.ok(dashboard.payload.data.recentOrders.some((order) => order.orderNumber === orderNumber));

    const rider = await demoLogin('rider.demo@fasty.example');
    const deliveries = await request('/rider/deliveries', { token: rider });
    assert.equal(deliveries.status, 200);
    assert.ok(deliveries.payload.data.some((item) => item.orderNumber === orderNumber));

    assert.equal((await request(`/rider/deliveries/${orderNumber}/verify-qr`, {
      method: 'POST', token: rider, body: { reference: 'NOT-A-REAL-BAG' }
    })).status, 400);

    const otherRider = await demoLogin('rider-two.demo@fasty.example').catch(() => null);
    assert.ok(otherRider, 'A second rider demo fixture is required');
    assert.equal((await request(`/rider/deliveries/${orderNumber}/collect`, {
      method: 'POST', token: otherRider, body: { bagIds: [bag.bagId] }
    })).status, 403);

    const riderQr = await request(`/rider/deliveries/${orderNumber}/verify-qr`, {
      method: 'POST', token: rider, body: { reference: bag.qrReference }
    });
    assert.equal(riderQr.status, 200);

    const duplicateQr = await request(`/rider/deliveries/${orderNumber}/verify-qr`, {
      method: 'POST', token: rider, body: { reference: bag.qrReference }
    });
    assert.equal([200, 409].includes(duplicateQr.status), true);

    const wrongCollection = await request(`/rider/deliveries/${orderNumber}/collect`, {
      method: 'POST', token: rider, body: { bagIds: ['wrong-bag-id'] }
    });
    assert.equal([400, 409].includes(wrongCollection.status), true);

    const collected = await request(`/rider/deliveries/${orderNumber}/collect`, {
      method: 'POST', token: rider, body: { bagIds: [bag.bagId] }
    });
    assert.equal(collected.status, 200);
    assert.equal(collected.payload.data.status, 'out_for_delivery');

    const duplicateCollection = await request(`/rider/deliveries/${orderNumber}/collect`, {
      method: 'POST', token: rider, body: { bagIds: [bag.bagId] }
    });
    assert.equal(duplicateCollection.status, 400);

    const deliveryPin = delivery.rider.deliveryPin;
    assert.ok(deliveryPin);

    const wrongPin = await request(`/rider/deliveries/${orderNumber}/deliver`, {
      method: 'POST', token: rider, body: { pin: '000000' }
    });
    assert.equal([400, 409].includes(wrongPin.status), true);

    const delivered = await request(`/rider/deliveries/${orderNumber}/deliver`, {
      method: 'POST', token: rider, body: { pin: deliveryPin }
    });
    assert.equal(delivered.status, 200);
    assert.equal(delivered.payload.data.status, 'delivered');

    const duplicateDelivery = await request(`/rider/deliveries/${orderNumber}/deliver`, {
      method: 'POST', token: rider, body: { pin: deliveryPin }
    });
    assert.equal(duplicateDelivery.status, 400);

    const completedCustomerView = await request(`/orders/${orderNumber}`, { token: customer.token });
    assert.equal(completedCustomerView.status, 200);
    assert.equal(completedCustomerView.payload.data.status, 'delivered');

    const persisted = memoryStore.orders.find((order) => order.orderNumber === orderNumber);
    assert.equal(persisted.status, 'delivered');
    assert.equal(persisted.inventoryReservation.state, 'committed');
    assert.equal(persisted.warehouse.bags[0].status, 'packed');
    assert.equal(persisted.warehouse.stage, 'ready_dispatch');
  });

  it('rejects out-of-stock and stale payment requests while preserving stock', async () => {
    const customer = await registerCustomer('stock');
    const checkout = await prepaidOrder(customer.token, { quantity: 999, idempotencyKey: 'stock-out-key-001' });
    assert.equal(checkout.status, 400);
    assert.equal(memoryStore.orders.length, 0);

    const valid = await prepaidOrder(customer.token, { quantity: 1, idempotencyKey: 'stale-pay-key-001' });
    assert.equal(valid.status, 201);

    const stale = await request(`/orders/${valid.payload.data.orderNumber}/payment`, {
      method: 'POST', token: customer.token,
      idempotencyKey: 'stale-payment-key',
      body: { outcome: 'success', paymentMethod: 'momo_mtn_simulated', expectedStateVersion: 99 }
    });
    assert.equal(stale.status, 409);
  });

  it('covers payment failure, cancellation approval/rejection and race controls', async () => {
    const customer = await registerCustomer('failure');
    const admin = await demoLogin('admin.demo@fasty.example');

    const failedCheckout = await prepaidOrder(customer.token, { quantity: 1, idempotencyKey: 'failed-order-key-001' });
    assert.equal(failedCheckout.status, 201);

    const plantain = memoryStore.products.find((product) => product.id === 'prd-plantain');
    const reservedBefore = plantain.reserved;
    const failed = await request(`/orders/${failedCheckout.payload.data.orderNumber}/payment`, {
      method: 'POST', token: customer.token,
      idempotencyKey: 'failed-payment-key-001',
      body: { outcome: 'failure', paymentMethod: 'momo_mtn_simulated' }
    });
    assert.equal(failed.status, 200);
    assert.equal(failed.payload.data.status, 'simulated_failed');
    const failedOrder = memoryStore.orders.find((order) => order.orderNumber === failedCheckout.payload.data.orderNumber);
    assert.equal(failedOrder.inventoryReservation.state, 'released');
    assert.equal(plantain.reserved, reservedBefore - 1);

    const approvedCheckout = await prepaidOrder(customer.token, { quantity: 1, idempotencyKey: 'cancel-approved-key-001' });
    assert.equal(approvedCheckout.status, 201);
    const approvedNumber = approvedCheckout.payload.data.orderNumber;

    const pending = await request(`/orders/${approvedNumber}/cancel`, {
      method: 'POST', token: customer.token, body: { reason: 'changed_mind', note: 'Acceptance cancellation' }
    });
    assert.equal(pending.status, 200);

    const paymentRace = await request(`/orders/${approvedNumber}/payment`, {
      method: 'POST', token: customer.token,
      idempotencyKey: 'cancel-race-payment',
      body: { outcome: 'success', paymentMethod: 'momo_mtn_simulated' }
    });
    assert.equal(paymentRace.status, 409);

    const approvals = await Promise.all([
      request(`/admin/orders/${approvedNumber}/cancellation`, {
        method: 'POST', token: admin,
        body: { decision: 'approve', note: 'Approved once' }
      }),
      request(`/admin/orders/${approvedNumber}/cancellation`, {
        method: 'POST', token: admin,
        body: { decision: 'approve', note: 'Duplicate approval' }
      })
    ]);
    assert.equal(approvals.filter((result) => result.status === 200).length, 1);
    assert.equal(approvals.filter((result) => [400, 409].includes(result.status)).length, 1);

    const approvedOrder = memoryStore.orders.find((order) => order.orderNumber === approvedNumber);
    assert.equal(approvedOrder.status, 'cancelled');
    assert.equal(approvedOrder.inventoryReservation.state, 'released');

    const rejectedCheckout = await prepaidOrder(customer.token, { quantity: 1, idempotencyKey: 'cancel-rejected-key-001' });
    assert.equal(rejectedCheckout.status, 201);
    assert.equal((await request(`/orders/${rejectedCheckout.payload.data.orderNumber}/cancel`, {
      method: 'POST', token: customer.token,
      body: { reason: 'changed_mind', note: 'Reject this request' }
    })).status, 200);
    const rejected = await request(`/admin/orders/${rejectedCheckout.payload.data.orderNumber}/cancellation`, {
      method: 'POST', token: admin,
      body: { decision: 'reject', note: 'Order remains valid' }
    });
    assert.equal(rejected.status, 200);
    const rejectedOrder = memoryStore.orders.find((order) => order.orderNumber === rejectedCheckout.payload.data.orderNumber);
    assert.equal(rejectedOrder.cancellation.status, 'rejected');
    assert.equal(rejectedOrder.inventoryReservation.state, 'reserved');

    const staleDecision = await request(`/admin/orders/${rejectedCheckout.payload.data.orderNumber}/cancellation`, {
      method: 'POST', token: admin,
      body: { decision: 'approve', expectedStateVersion: 999, note: 'Stale' }
    });
    assert.equal([400, 409].includes(staleDecision.status), true);
  });

  it('verifies promotion replay and concurrent usage without double increment', async () => {
    const customer = await registerCustomer('promotion');
    memoryStore.promotions.push({
      id: 'promo-acceptance',
      promotionId: 'promo-acceptance',
      code: 'ACCEPT10',
      title: 'Acceptance promotion',
      description: '',
      discountType: 'fixed',
      value: 10,
      minOrderValueGhs: 0,
      categories: [],
      productIds: [],
      isActive: true,
      usageLimit: 1,
      usageCount: 0,
      startDate: new Date('2020-01-01').toISOString(),
      endDate: new Date('2099-01-01').toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });

    const validation = await request('/orders/promo/validate', {
      method: 'POST', token: customer.token,
      body: { code: 'ACCEPT10', fulfilmentMethod: 'delivery', items: [{ productId: 'prd-plantain', quantity: 1 }] }
    });
    assert.equal(validation.status, 200);

    const create = (key) => {
      const body = {
        customerName: 'Promotion Customer', customerPhone: '0200000000',
        fulfilmentMethod: 'delivery', deliveryArea: 'Adum, Kumasi', deliveryAddress: 'Promo Street',
        paymentMethod: 'momo_mtn_simulated', promoCode: 'ACCEPT10',
        items: [{ productId: 'prd-plantain', quantity: 1 }]
      };
      return request('/orders/prepaid', { method: 'POST', token: customer.token, idempotencyKey: key, body });
    };

    const first = await create('promotion-checkout-001');
    assert.equal(first.status, 201);
    const replay = await create('promotion-checkout-001');
    assert.equal(replay.status, 200);
    assert.equal(replay.payload.data.orderNumber, first.payload.data.orderNumber);

    const promo = memoryStore.promotions.find((item) => item.code === 'ACCEPT10');
    assert.equal(promo.usageCount, 1);
    assert.equal(first.payload.data.promotion?.promotionId, promo.id);

    const competing = await Promise.all([
      create('promotion-checkout-002'),
      create('promotion-checkout-003')
    ]);
    assert.equal(competing.filter((result) => result.status === 201).length, 0);
    assert.equal(promo.usageCount, 1);

    const cancellation = await request(`/orders/${first.payload.data.orderNumber}/cancel`, {
      method: 'POST', token: customer.token,
      body: { reason: 'changed_mind', note: 'Promotion release test' }
    });
    assert.equal(cancellation.status, 200);
    assert.equal(promo.usageCount, 1);

    const admin = await demoLogin('admin.demo@fasty.example');
    const approval = await request(`/admin/orders/${first.payload.data.orderNumber}/cancellation`, {
      method: 'POST', token: admin,
      body: { decision: 'approve', note: 'Release promotion usage' }
    });
    assert.equal(approval.status, 200);
    const promoAfterApproval = memoryStore.promotions.find((item) => item.code === 'ACCEPT10');
    assert.equal(promoAfterApproval.usageCount, 0);
  });

  it('reports known payment and fulfilment states without inventing accounting rules', async () => {
    const customer = await registerCustomer('reporting');
    const admin = await demoLogin('admin.demo@fasty.example');

    const pending = await prepaidOrder(customer.token, { quantity: 1, idempotencyKey: 'report-pending-001' });
    assert.equal(pending.status, 201);

    const failed = await prepaidOrder(customer.token, { quantity: 1, idempotencyKey: 'report-failed-001' });
    assert.equal(failed.status, 201);
    await request(`/orders/${failed.payload.data.orderNumber}/payment`, {
      method: 'POST', token: customer.token,
      idempotencyKey: 'report-failed-pay-001',
      body: { outcome: 'failure', paymentMethod: 'momo_mtn_simulated' }
    });

    const paid = await prepaidOrder(customer.token, { quantity: 1, idempotencyKey: 'report-paid-001' });
    assert.equal(paid.status, 201);
    await request(`/orders/${paid.payload.data.orderNumber}/payment`, {
      method: 'POST', token: customer.token,
      idempotencyKey: 'report-paid-pay-001',
      body: { outcome: 'success', paymentMethod: 'momo_mtn_simulated' }
    });

    const cancelled = await prepaidOrder(customer.token, { quantity: 1, idempotencyKey: 'report-cancel-001' });
    assert.equal(cancelled.status, 201);
    await request(`/orders/${cancelled.payload.data.orderNumber}/cancel`, {
      method: 'POST', token: customer.token,
      body: { reason: 'changed_mind', note: 'Reporting fixture' }
    });
    await request(`/admin/orders/${cancelled.payload.data.orderNumber}/cancellation`, {
      method: 'POST', token: admin,
      body: { decision: 'approve', note: 'Reporting fixture cancellation' }
    });

    const dashboard = await request('/admin/dashboard', { token: admin });
    assert.equal(dashboard.status, 200);
    const stats = dashboard.payload.data;
    assert.equal(stats.totalOrders, 4);
    assert.equal(stats.awaitingProcessing, 0);
    assert.equal(stats.cancelled, 1);
    assert.equal(stats.revenue, paid.payload.data.totalGhs);
    assert.equal(stats.statusBreakdown.payment_pending, undefined);
    assert.equal(stats.statusBreakdown.payment_failed, undefined);
    assert.equal(stats.statusBreakdown.simulated_paid, undefined);
    assert.equal(stats.statusBreakdown.cancelled, 1);
    assert.equal(stats.statusBreakdown.delivered, 0);
    assert.equal(stats.cancelled, 1);
    assert.equal(stats.inProgress, 1);

    assert.equal(stats.revenue, paid.payload.data.totalGhs);

    assert.ok(stats.recentOrders.some((order) => order.orderNumber === pending.payload.data.orderNumber));
  });
});

describe('promotion usage lifecycle (Stage 3.4C)', () => {
  function seedLifecyclePromotion(code, overrides = {}) {
    const promotion = {
      id: `promo-${code.toLowerCase()}`,
      promotionId: `promo-${code.toLowerCase()}`,
      code,
      title: `${code} lifecycle promotion`,
      description: '',
      discountType: 'fixed',
      value: 10,
      minOrderValueGhs: 0,
      categories: [],
      productIds: [],
      isActive: true,
      usageLimit: 10,
      usageCount: 0,
      startDate: new Date('2020-01-01').toISOString(),
      endDate: new Date('2099-01-01').toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      ...overrides
    };
    memoryStore.promotions.push(promotion);
    return promotion;
  }

  const lifecyclePromotion = (code) => memoryStore.promotions.find((item) => item.code === code);
  const lifecycleOrder = (orderNumber) => memoryStore.orders.find((item) => item.orderNumber === orderNumber);
  const lifecycleProduct = () => memoryStore.products.find((product) => product.id === 'prd-plantain');

  const requestCancellation = (customer, orderNumber) => request(`/orders/${orderNumber}/cancel`, {
    method: 'POST',
    token: customer.token,
    body: { reason: 'changed_mind', note: 'Stage 3.4C lifecycle check' }
  });

  const decideCancellation = (admin, orderNumber, decision, note) =>
    request(`/admin/orders/${orderNumber}/cancellation`, {
      method: 'POST',
      token: admin,
      body: { decision, note }
    });

  it('keeps promotion usage unchanged when a cancellation request is rejected', async () => {
    const customer = await registerCustomer('lifecycle-reject');
    const admin = await demoLogin('admin.demo@fasty.example');
    seedLifecyclePromotion('LIFERECT10');

    const checkout = await prepaidOrder(customer.token, {
      quantity: 1, idempotencyKey: 'lifecycle-reject-001', promoCode: 'LIFERECT10'
    });
    assert.equal(checkout.status, 201);
    const orderNumber = checkout.payload.data.orderNumber;
    const promo = lifecyclePromotion('LIFERECT10');
    const product = lifecycleProduct();
    assert.equal(promo.usageCount, 1);
    assert.equal(product.reserved, 1);
    const priorStatus = lifecycleOrder(orderNumber).status;

    const requested = await requestCancellation(customer, orderNumber);
    assert.equal(requested.status, 200);
    assert.equal(promo.usageCount, 1);

    const rejected = await decideCancellation(admin, orderNumber, 'reject', 'Keep the order');
    assert.equal(rejected.status, 200);

    assert.equal(lifecyclePromotion('LIFERECT10').usageCount, 1);
    const record = lifecycleOrder(orderNumber);
    assert.equal(record.status, priorStatus);
    assert.equal(record.cancellation.status, 'rejected');
    assert.equal(record.inventoryReservation.state, 'reserved');
    assert.equal(lifecycleProduct().reserved, 1);
  });

  it('decrements promotion usage exactly once when concurrent duplicate approvals race', async () => {
    const customer = await registerCustomer('lifecycle-race');
    const admin = await demoLogin('admin.demo@fasty.example');
    seedLifecyclePromotion('LIFERACE10');

    const checkout = await prepaidOrder(customer.token, {
      quantity: 1, idempotencyKey: 'lifecycle-race-001', promoCode: 'LIFERACE10'
    });
    assert.equal(checkout.status, 201);
    const orderNumber = checkout.payload.data.orderNumber;
    const promo = lifecyclePromotion('LIFERACE10');
    const product = lifecycleProduct();
    assert.equal(promo.usageCount, 1);
    assert.equal(product.reserved, 1);

    assert.equal((await requestCancellation(customer, orderNumber)).status, 200);
    assert.equal(promo.usageCount, 1);

    const decisions = await Promise.all([
      decideCancellation(admin, orderNumber, 'approve', 'Approved once'),
      decideCancellation(admin, orderNumber, 'approve', 'Duplicate approval')
    ]);
    assert.equal(decisions.filter((item) => item.status === 200).length, 1);
    assert.equal(decisions.filter((item) => [400, 409].includes(item.status)).length, 1);

    assert.equal(lifecyclePromotion('LIFERACE10').usageCount, 0);
    assert.equal(lifecycleProduct().reserved, 0);
    const record = lifecycleOrder(orderNumber);
    assert.equal(record.status, 'cancelled');
    assert.equal(record.cancellation.status, 'approved');
    assert.equal(record.inventoryReservation.state, 'released');
    const approvals = memoryStore.warehouseActivities.filter(
      (item) => item.orderNumber === orderNumber && item.type === 'cancellation_approved'
    );
    assert.equal(approvals.length, 1);
  });

  it('retains the checkout promotion increment after a definitive payment failure', async () => {
    const customer = await registerCustomer('lifecycle-payment');
    seedLifecyclePromotion('LIFEPAY10');

    const checkout = await prepaidOrder(customer.token, {
      quantity: 1, idempotencyKey: 'lifecycle-payment-001', promoCode: 'LIFEPAY10'
    });
    assert.equal(checkout.status, 201);
    const orderNumber = checkout.payload.data.orderNumber;
    const promo = lifecyclePromotion('LIFEPAY10');
    const product = lifecycleProduct();
    assert.equal(promo.usageCount, 1);
    assert.equal(product.reserved, 1);

    const failed = await request(`/orders/${orderNumber}/payment`, {
      method: 'POST',
      token: customer.token,
      idempotencyKey: 'lifecycle-payment-fail-001',
      body: { outcome: 'failure', paymentMethod: 'momo_mtn_simulated' }
    });
    assert.equal(failed.status, 200);
    assert.equal(failed.payload.data.status, 'simulated_failed');

    const record = lifecycleOrder(orderNumber);
    assert.equal(record.status, 'payment_failed');
    assert.equal(record.inventoryReservation.state, 'released');
    assert.equal(lifecycleProduct().reserved, 0);
    assert.equal(lifecyclePromotion('LIFEPAY10').usageCount, 1);
  });

  it('floors promotion usage at zero when approving a cancellation', async () => {
    const customer = await registerCustomer('lifecycle-floor');
    const admin = await demoLogin('admin.demo@fasty.example');
    seedLifecyclePromotion('LIFEFLOOR10');

    const checkout = await prepaidOrder(customer.token, {
      quantity: 1, idempotencyKey: 'lifecycle-floor-001', promoCode: 'LIFEFLOOR10'
    });
    assert.equal(checkout.status, 201);
    const orderNumber = checkout.payload.data.orderNumber;
    const promo = lifecyclePromotion('LIFEFLOOR10');
    const product = lifecycleProduct();
    assert.equal(promo.usageCount, 1);

    promo.usageCount = 0;

    assert.equal((await requestCancellation(customer, orderNumber)).status, 200);
    const approved = await decideCancellation(admin, orderNumber, 'approve', 'Floor check');
    assert.equal(approved.status, 200);

    assert.equal(lifecyclePromotion('LIFEFLOOR10').usageCount, 0);
    assert.equal(lifecycleOrder(orderNumber).status, 'cancelled');
    assert.equal(lifecycleProduct().reserved, 0);
  });

  it('fails closed without side effects when the order promotion reference cannot be resolved', async () => {
    const customer = await registerCustomer('lifecycle-unresolved');
    const admin = await demoLogin('admin.demo@fasty.example');
    seedLifecyclePromotion('LIFEFAIL10');

    const checkout = await prepaidOrder(customer.token, {
      quantity: 1, idempotencyKey: 'lifecycle-fail-001', promoCode: 'LIFEFAIL10'
    });
    assert.equal(checkout.status, 201);
    const orderNumber = checkout.payload.data.orderNumber;
    const promo = lifecyclePromotion('LIFEFAIL10');
    const product = lifecycleProduct();
    assert.equal(promo.usageCount, 1);

    assert.equal((await requestCancellation(customer, orderNumber)).status, 200);
    const record = lifecycleOrder(orderNumber);
    record.promotion = { ...record.promotion, promotionId: 'unresolvable-promotion-ref' };

    const approved = await decideCancellation(admin, orderNumber, 'approve', 'Unresolved promotion');
    assert.equal(approved.status, 400);
    assert.match(approved.payload.error.message, /Unable to decrement promotion usage/);

    assert.equal(lifecyclePromotion('LIFEFAIL10').usageCount, 1);
    const after = lifecycleOrder(orderNumber);
    assert.equal(after.status, 'cancellation_requested');
    assert.equal(after.cancellation.status, 'pending');
    assert.equal(after.inventoryReservation.state, 'reserved');
    assert.equal(lifecycleProduct().reserved, 1);
  });
});
