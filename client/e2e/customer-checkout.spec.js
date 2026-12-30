import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

process.env.NODE_ENV = 'test';
process.env.DB_MODE = 'mongodb';

const DEMO_ACCESS_KEY = 'fasty-playwright-integration-only';
const CUSTOMER_EMAIL = 'customer.demo@fasty.example';
const WAREHOUSE_EMAIL = 'warehouse.demo@fasty.example';
const RECOVERY_STORAGE_PREFIX = 'fasty.paymentRecovery.v1.';

let mongoContext;
let Product;
let Order;
let PaymentAttempt;
let CheckoutIdempotency;
let productFixture;
let productId;
let createdOrderNumbers = new Set();

function captureCheckoutRequests(page) {
  const requests = [];
  page.on('request', (request) => {
    if (request.method() !== 'POST') return;
    const pathname = new URL(request.url()).pathname;
    if (pathname.endsWith('/orders/prepaid') || /\/orders\/[^/]+\/payment$/.test(pathname)) {
      requests.push({
        pathname,
        idempotencyKey: request.headers()['idempotency-key'],
        body: request.postDataJSON()
      });
    }
  });
  return requests;
}

async function readRecovery(page) {
  return page.evaluate((prefix) => {
    const record = Object.entries(sessionStorage).find(([key]) => key.startsWith(prefix));
    return record ? JSON.parse(record[1]) : null;
  }, RECOVERY_STORAGE_PREFIX);
}

async function setPaymentMethod(page, method) {
  await page.locator(`input[name="paymentMethod"][value="${method}"]`).check();
}

async function setOutcome(page, outcome) {
  await page.locator(`input[name="simulatedPaymentOutcome"][value="${outcome}"]`).check();
}

async function startCheckout(page) {
  await page.goto('/shop');
  await page.getByRole('button', { name: `Add ${productFixture.name} to basket` }).click();
  await page.getByRole('link', { name: /^Shopping basket,/ }).click();
  await page.getByRole('link', { name: 'Proceed to demo checkout' }).click();
  await expect(page.getByRole('heading', { name: 'Demo checkout' })).toBeVisible();

  await page.locator('#customerName').fill(`Browser Test ${productFixture.slug.slice(-8)}`);
  await page.locator('#customerPhone').fill('000-000-0000');
  await page.locator('input[name="fulfilmentMethod"][value="pickup"]').check();
  await setPaymentMethod(page, 'momo_mtn_simulated');
}

async function submitOutcome(page, outcome) {
  await setOutcome(page, outcome);
  await page.getByRole('button', { name: 'Place demo order' }).click();
}

async function pendingOrderNumber(page) {
  await expect(page.getByTestId('payment-recovery')).toBeVisible();
  const orderNumber = (await page.locator('[data-testid="payment-recovery"] span.font-mono').textContent())?.trim();
  expect(orderNumber).toBeTruthy();
  return orderNumber;
}

async function confirmationOrderNumber(page) {
  await page.waitForURL(/\/orders\/[^/]+\/confirmation$/);
  return decodeURIComponent(new URL(page.url()).pathname.split('/').at(-2));
}

async function persistedOrder(orderNumber) {
  const record = await Order.findOne({ orderNumber }).lean();
  expect(record).toBeTruthy();
  return record;
}

async function expectOrderCounts(orderNumber, { attempts }) {
  expect(await Order.countDocuments({ orderNumber })).toBe(1);
  expect(await CheckoutIdempotency.countDocuments({ orderNumber })).toBe(1);
  expect(await PaymentAttempt.countDocuments({ orderNumber })).toBe(attempts);
}

async function apiFromBrowser(page, path, { method = 'GET', body } = {}) {
  return page.evaluate(async ({ path, method, body }) => {
    const token = sessionStorage.getItem('fasty.demoToken');
    const response = await fetch(`/api/v1${path}`, {
      method,
      headers: {
        ...(token ? { 'x-demo-token': token } : {}),
        ...(body === undefined ? {} : { 'content-type': 'application/json' })
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
    return { status: response.status, payload: await response.json() };
  }, { path, method, body });
}

test.beforeAll(async () => {
  const { createMongoIntegrationContext } = await import('../../server/test/mongodb/helper.js');
  mongoContext = await createMongoIntegrationContext();
  ({ Product, Order, PaymentAttempt, CheckoutIdempotency } = mongoContext.models);
});

test.beforeEach(async ({ page }) => {
  createdOrderNumbers = new Set();
  const suffix = randomUUID().replaceAll('-', '').toLowerCase();
  productFixture = {
    slug: `e2e-${suffix}`,
    name: `E2E Sample ${suffix.slice(-8)}`
  };
  const product = await Product.create({
    slug: productFixture.slug,
    name: productFixture.name,
    category: 'Integration Tests',
    unit: 'unit',
    priceGhs: 12,
    stock: 25,
    reserved: 0,
    sku: `E2E-${suffix.slice(-12).toUpperCase()}`,
    barcode: String(10000000 + Math.floor(Math.random() * 89999999)),
    isActive: true,
    description: 'Fictional browser-test item.'
  });
  productId = product._id;

  page.on('dialog', async (dialog) => {
    if (dialog.type() === 'prompt') await dialog.accept(DEMO_ACCESS_KEY);
    else await dialog.dismiss();
  });
  await page.goto('/demo');
  await expect(page.locator('#demo-profile')).toBeVisible();
  await expect(page.locator(`#demo-profile option[value="${CUSTOMER_EMAIL}"]`)).toHaveCount(1);
  await page.locator('#demo-profile').selectOption(CUSTOMER_EMAIL);
  await expect(page.getByRole('link', { name: 'Demo account and profile' })).toContainText('Kwame Mensah');
});

test.afterEach(async () => {
  if (!mongoContext || !productId) return;

  const relatedOrders = await Order.find({ 'items.productId': productId.toString() })
    .select('orderNumber')
    .lean();
  for (const order of relatedOrders) createdOrderNumbers.add(order.orderNumber);
  const orderNumbers = [...createdOrderNumbers];

  // Delete only this test's uniquely-fixtured records in the validated
  // integration database. Never clear a collection or use MONGODB_URI.
  if (orderNumbers.length) {
    await PaymentAttempt.deleteMany({ orderNumber: { $in: orderNumbers } });
    await CheckoutIdempotency.deleteMany({ orderNumber: { $in: orderNumbers } });
    await Order.deleteMany({ orderNumber: { $in: orderNumbers } });
  }
  await Product.deleteOne({ _id: productId });
  productId = null;
  productFixture = null;
  createdOrderNumbers.clear();
});

test.afterAll(async () => {
  if (mongoContext) await mongoContext.close();
});

test('1. successful simulated payment persists one confirmed order and one payment attempt', async ({ page }) => {
  const requests = captureCheckoutRequests(page);
  await startCheckout(page);
  await submitOutcome(page, 'success');

  await expect(page.getByRole('heading', { name: /simulated payment was successful/i })).toBeVisible();
  const orderNumber = await confirmationOrderNumber(page);
  createdOrderNumbers.add(orderNumber);

  const order = await persistedOrder(orderNumber);
  expect(order.status).toBe('confirmed');
  expect(order.payment.status).toBe('simulated_paid');
  expect(order.inventoryReservation.state).toBe('reserved');
  await expectOrderCounts(orderNumber, { attempts: 1 });
  expect((await Product.findById(productId).lean()).reserved).toBe(1);
  expect(requests.filter((request) => request.pathname.endsWith('/orders/prepaid'))).toHaveLength(1);
  expect(requests.filter((request) => /\/payment$/.test(request.pathname))).toHaveLength(1);

  await page.getByRole('button', { name: 'Track this demo order' }).click();
  await expect(page.getByText('Payment status: simulated (simulated_paid).')).toBeVisible();
  await expect(page.getByText('Confirmed', { exact: true }).first()).toBeVisible();
});

test('2. pending payment recovers the same order, payment key, and reservation after refresh', async ({ page }) => {
  await startCheckout(page);
  await submitOutcome(page, 'pending');

  const orderNumber = await pendingOrderNumber(page);
  createdOrderNumbers.add(orderNumber);
  const beforeRefresh = await readRecovery(page);
  expect(beforeRefresh.orderNumber).toBe(orderNumber);
  expect(beforeRefresh.checkoutKey).toBeTruthy();
  expect(beforeRefresh.paymentKey).toBeTruthy();
  await expectOrderCounts(orderNumber, { attempts: 1 });
  expect((await persistedOrder(orderNumber)).status).toBe('payment_pending');
  expect((await Product.findById(productId).lean()).reserved).toBe(1);

  await page.reload();
  await expect(page.getByTestId('payment-recovery')).toContainText(orderNumber);
  const afterRefresh = await readRecovery(page);
  expect(afterRefresh.orderNumber).toBe(orderNumber);
  expect(afterRefresh.checkoutKey).toBe(beforeRefresh.checkoutKey);
  expect(afterRefresh.paymentKey).toBe(beforeRefresh.paymentKey);
  await expectOrderCounts(orderNumber, { attempts: 1 });
  expect((await Product.findById(productId).lean()).reserved).toBe(1);
});

test('3. explicit success resolves a pending payment on the same order', async ({ page }) => {
  const requests = captureCheckoutRequests(page);
  await startCheckout(page);
  await submitOutcome(page, 'pending');
  const orderNumber = await pendingOrderNumber(page);
  createdOrderNumbers.add(orderNumber);
  const pendingRecovery = await readRecovery(page);
  const originalAttempt = await PaymentAttempt.findOne({ orderNumber }).lean();
  expect(originalAttempt.idempotencyKey).toBe(pendingRecovery.paymentKey);

  await setOutcome(page, 'success');
  await page.getByRole('button', { name: 'Place demo order' }).click();
  await expect(page.getByRole('heading', { name: /simulated payment was successful/i })).toBeVisible();
  expect(await confirmationOrderNumber(page)).toBe(orderNumber);

  const order = await persistedOrder(orderNumber);
  expect(order.status).toBe('confirmed');
  expect(order.payment.status).toBe('simulated_paid');
  await expectOrderCounts(orderNumber, { attempts: 2 });
  const attempts = await PaymentAttempt.find({ orderNumber }).sort({ createdAt: 1 }).lean();
  expect(attempts.filter((attempt) => attempt.isCurrent)).toHaveLength(1);
  expect(attempts.find((attempt) => attempt.isCurrent).status).toBe('simulated_paid');
  expect(attempts.find((attempt) => attempt.idempotencyKey === pendingRecovery.paymentKey).failureReason).toBe('superseded');
  const resolutionRequest = requests.filter((request) => /\/payment$/.test(request.pathname)).at(-1);
  expect(resolutionRequest.idempotencyKey).not.toBe(pendingRecovery.paymentKey);
});

test('4. explicit failure releases inventory and the failed order cannot enter warehouse fulfilment', async ({ page }) => {
  await startCheckout(page);
  await submitOutcome(page, 'pending');
  const orderNumber = await pendingOrderNumber(page);
  createdOrderNumbers.add(orderNumber);

  await setOutcome(page, 'failure');
  await page.getByRole('button', { name: 'Place demo order' }).click();
  await expect(page.getByText(/server released the inventory reservation/i)).toBeVisible();

  const order = await persistedOrder(orderNumber);
  expect(order.status).toBe('payment_failed');
  expect(order.payment.status).toBe('simulated_failed');
  expect(order.inventoryReservation.state).toBe('released');
  expect(order.inventoryReleasedAt).toBeTruthy();
  await expectOrderCounts(orderNumber, { attempts: 2 });
  expect((await Product.findById(productId).lean()).reserved).toBe(0);

  await page.goto('/account');
  await expect(
    page.locator(`#account-profile option[value="${WAREHOUSE_EMAIL}"]`)
  ).toHaveCount(1);
  await page.locator('#account-profile').selectOption(WAREHOUSE_EMAIL);
  await expect(page.getByRole('link', { name: 'Demo account and profile' })).toContainText('Akosua Boateng');
  const queue = await apiFromBrowser(page, '/warehouse/orders');
  expect(queue.status).toBe(200);
  expect(queue.payload.data.some((entry) => entry.orderNumber === orderNumber)).toBe(false);
  const claim = await apiFromBrowser(
    page,
    `/warehouse/orders/${encodeURIComponent(orderNumber)}/claim`,
    { method: 'POST' }
  );
  console.log('[Scenario 4 warehouse claim response]', JSON.stringify(claim, null, 2));

  expect(claim.status).toBe(400);
  expect(claim.payload.error.message).toMatch(/only placed or confirmed incoming orders can be claimed/i);
  expect((await persistedOrder(orderNumber)).status).toBe('payment_failed');
});

test('5. duplicate checkout and payment submissions replay safely without duplicate operations', async ({ page }) => {
  const requests = captureCheckoutRequests(page);
  await startCheckout(page);
  await setOutcome(page, 'success');
  await page.getByRole('button', { name: 'Place demo order' }).dblclick();
  await expect(page.getByRole('heading', { name: /simulated payment was successful/i })).toBeVisible();

  const orderNumber = await confirmationOrderNumber(page);
  createdOrderNumbers.add(orderNumber);
  const checkoutRequest = requests.find((request) => request.pathname.endsWith('/orders/prepaid'));
  const paymentRequest = requests.find((request) => /\/payment$/.test(request.pathname));
  expect(checkoutRequest).toBeTruthy();
  expect(paymentRequest).toBeTruthy();

  const checkoutReplay = await page.evaluate(async ({ key, body }) => {
    const response = await fetch('/api/v1/orders/prepaid', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-demo-token': sessionStorage.getItem('fasty.demoToken'),
        'Idempotency-Key': key
      },
      body: JSON.stringify(body)
    });
    return { status: response.status, payload: await response.json() };
  }, { key: checkoutRequest.idempotencyKey, body: checkoutRequest.body });
  expect(checkoutReplay.status).toBe(200);
  expect(checkoutReplay.payload.data.orderNumber).toBe(orderNumber);

  const paymentReplay = await page.evaluate(async ({ key, orderNumber, body }) => {
    const response = await fetch(`/api/v1/orders/${encodeURIComponent(orderNumber)}/payment`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-demo-token': sessionStorage.getItem('fasty.demoToken'),
        'Idempotency-Key': key
      },
      body: JSON.stringify(body)
    });
    return { status: response.status, payload: await response.json() };
  }, {
    key: paymentRequest.idempotencyKey,
    orderNumber,
    body: paymentRequest.body
  });
  expect(paymentReplay.status).toBe(200);
  expect(paymentReplay.payload.data.status).toBe('simulated_paid');
  await expectOrderCounts(orderNumber, { attempts: 1 });
  expect((await Product.findById(productId).lean()).reserved).toBe(1);
});

test('6. legacy simulated COD checkout still completes without a prepaid payment attempt', async ({ page }) => {
  const requests = captureCheckoutRequests(page);
  await startCheckout(page);
  await setPaymentMethod(page, 'cash_on_delivery_simulated');
  // Checkout requires an explicit demo result; legacy COD still posts through
  // its existing endpoint and does not create a payment-attempt record.
  await setOutcome(page, 'success');
  await page.getByRole('button', { name: 'Place demo order' }).click();
  await page.waitForURL(/\/orders\/[^/]+\/confirmation$/);

  const orderNumber = await confirmationOrderNumber(page);
  createdOrderNumbers.add(orderNumber);
  const order = await persistedOrder(orderNumber);
  expect(order.status).toBe('placed');
  expect(order.payment.method).toBe('cash_on_delivery_simulated');
  expect(order.payment.status).toBe('simulated_pending');
  expect(await Order.countDocuments({ orderNumber })).toBe(1);
  expect(await CheckoutIdempotency.countDocuments({ orderNumber })).toBe(0);
  expect(await PaymentAttempt.countDocuments({ orderNumber })).toBe(0);
  expect(requests.some((request) => request.pathname.endsWith('/orders/prepaid'))).toBe(false);
  expect((await Product.findById(productId).lean()).reserved).toBe(1);
  await expect(page.getByRole('heading', { name: /awaiting simulated payment/i })).toBeVisible();
});

test('7. failed payment then edited checkout creates a new order with a new checkout key', async ({ page }) => {
  const requests = captureCheckoutRequests(page);
  await startCheckout(page);
  await submitOutcome(page, 'failure');
  await expect(page.getByRole('alert').filter({ hasText: 'The simulated payment failed.' })).toBeVisible();

  const firstCheckout = requests.find((request) => request.pathname.endsWith('/orders/prepaid'));
  expect(firstCheckout?.idempotencyKey).toBeTruthy();
  expect(await readRecovery(page)).toBeNull();
  const failedOrder = await Order.findOne({ 'items.productId': productId.toString() }).lean();
  expect(failedOrder).toBeTruthy();
  expect(failedOrder.payment.status).toBe('simulated_failed');
  createdOrderNumbers.add(failedOrder.orderNumber);

  await page.locator('#customerName').fill('Updated Browser Test Customer');
  await submitOutcome(page, 'success');
  await expect(page.getByRole('heading', { name: /simulated payment was successful/i })).toBeVisible();
  const successfulOrderNumber = await confirmationOrderNumber(page);
  createdOrderNumbers.add(successfulOrderNumber);
  expect(successfulOrderNumber).not.toBe(failedOrder.orderNumber);

  const checkoutRequests = requests.filter((request) => request.pathname.endsWith('/orders/prepaid'));
  expect(checkoutRequests).toHaveLength(2);
  expect(checkoutRequests[1].idempotencyKey).not.toBe(firstCheckout.idempotencyKey);
  expect(checkoutRequests[1].body.customerName).toBe('Updated Browser Test Customer');
  const successfulOrder = await persistedOrder(successfulOrderNumber);
  expect(successfulOrder.payment.status).toBe('simulated_paid');
});

test('8. two consecutive successful orders in one browser session use different checkout keys', async ({ page }) => {
  const requests = captureCheckoutRequests(page);
  await startCheckout(page);
  await submitOutcome(page, 'success');
  await expect(page.getByRole('heading', { name: /simulated payment was successful/i })).toBeVisible();
  const firstOrderNumber = await confirmationOrderNumber(page);
  createdOrderNumbers.add(firstOrderNumber);

  await startCheckout(page);
  await submitOutcome(page, 'success');
  await expect(page.getByRole('heading', { name: /simulated payment was successful/i })).toBeVisible();
  const secondOrderNumber = await confirmationOrderNumber(page);
  createdOrderNumbers.add(secondOrderNumber);
  expect(secondOrderNumber).not.toBe(firstOrderNumber);

  const checkoutRequests = requests.filter((request) => request.pathname.endsWith('/orders/prepaid'));
  expect(checkoutRequests).toHaveLength(2);
  expect(checkoutRequests[0].idempotencyKey).toBeTruthy();
  expect(checkoutRequests[1].idempotencyKey).toBeTruthy();
  expect(checkoutRequests[1].idempotencyKey).not.toBe(checkoutRequests[0].idempotencyKey);
  await expectOrderCounts(firstOrderNumber, { attempts: 1 });
  await expectOrderCounts(secondOrderNumber, { attempts: 1 });
});

test('9. refresh, API timeouts, server errors, and retries preserve idempotency keys', async ({ page }) => {
  const requests = captureCheckoutRequests(page);
  const paymentResponses = [];
  page.on('response', async (response) => {
    if (!/\/orders\/[^/]+\/payment$/.test(new URL(response.url()).pathname)) return;
    if (response.request().method() !== 'POST') return;
    let payload = null;
    try { payload = await response.json(); } catch { /* aborted/network response */ }
    paymentResponses.push({ status: response.status(), payload });
  });

  let releaseFirstCheckout;
  let firstCheckoutStarted;
  const checkoutStarted = new Promise((resolve) => { firstCheckoutStarted = resolve; });
  const firstCheckoutGate = new Promise((resolve) => { releaseFirstCheckout = resolve; });
  let checkoutRouteCount = 0;
  await page.route('**/api/v1/orders/prepaid', async (route) => {
    checkoutRouteCount += 1;
    if (checkoutRouteCount === 1) {
      firstCheckoutStarted();
      await firstCheckoutGate;
      await route.abort('timedout').catch(() => {});
      return;
    }
    if (checkoutRouteCount === 2) {
      await route.abort('timedout');
      return;
    }
    const response = await route.fetch();
    await route.fulfill({ response });
  });

  await startCheckout(page);
  await setOutcome(page, 'success');
  await page.getByRole('button', { name: 'Place demo order' }).click();
  await checkoutStarted;
  const keyDuringCheckout = await readRecovery(page);
  await page.reload();
  releaseFirstCheckout();
  await expect(page.getByRole('heading', { name: 'Demo checkout' })).toBeVisible();
  expect((await readRecovery(page)).checkoutKey).toBe(keyDuringCheckout.checkoutKey);

  await setOutcome(page, 'success');
  await page.getByRole('button', { name: 'Place demo order' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Cannot reach the FASTY API. Is the backend running?' })).toBeVisible();
  expect((await readRecovery(page)).checkoutKey).toBe(keyDuringCheckout.checkoutKey);

  let paymentRouteCount = 0;
  await page.route('**/api/v1/orders/*/payment', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.continue();
      return;
    }
    paymentRouteCount += 1;
    if (paymentRouteCount === 1) {
      await route.abort('timedout');
      return;
    }
    if (paymentRouteCount === 2) {
      const orderNumber = decodeURIComponent(new URL(route.request().url()).pathname.split('/').at(-2));
      const submittedVersion = route.request().postDataJSON().expectedStateVersion;
      const changed = await Order.updateOne({ orderNumber }, { $inc: { stateVersion: 1 } });
      expect(changed.modifiedCount).toBe(1);
      expect(submittedVersion).toBe(0);
      const response = await route.fetch();
      await route.fulfill({ response });
      return;
    }
    const response = await route.fetch();
    await route.fulfill({ response });
  });

  // Third checkout request reaches the real server. The first payment request
  // times out before reaching it, and the retry then receives a genuine 409
  // caused by a concurrent state-version change in this uniquely-fixtured order.
  await page.getByRole('button', { name: 'Place demo order' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Cannot reach the FASTY API. Is the backend running?' })).toBeVisible();
  const orderNumber = (await readRecovery(page)).orderNumber;
  expect(orderNumber).toBeTruthy();
  createdOrderNumbers.add(orderNumber);
  const originalPaymentKey = (await readRecovery(page)).paymentKey;

  await page.reload();
  await expect(page.getByTestId('payment-recovery')).toContainText(orderNumber);
  await setOutcome(page, 'success');
  await page.getByRole('button', { name: 'Place demo order' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'The order state has changed' })).toBeVisible();
  expect(paymentResponses.some((entry) => entry.status === 409
    && entry.payload?.error?.message === 'The order state has changed')).toBe(true);
  expect((await readRecovery(page)).paymentKey).toBe(originalPaymentKey);

  await page.getByRole('button', { name: 'Place demo order' }).click();
  await expect(page.getByRole('heading', { name: /simulated payment was successful/i })).toBeVisible();
  expect(await confirmationOrderNumber(page)).toBe(orderNumber);

  const checkoutRequests = requests.filter((request) => request.pathname.endsWith('/orders/prepaid'));
  const paymentRequests = requests.filter((request) => /\/payment$/.test(request.pathname));
  expect(checkoutRequests.length).toBeGreaterThanOrEqual(3);
  expect(new Set(checkoutRequests.map((request) => request.idempotencyKey))).toEqual(new Set([keyDuringCheckout.checkoutKey]));
  expect(paymentRequests).toHaveLength(3);
  expect(new Set(paymentRequests.map((request) => request.idempotencyKey))).toEqual(new Set([originalPaymentKey]));
  expect(paymentRequests.every((request) => request.body.outcome === 'success')).toBe(true);

  const order = await persistedOrder(orderNumber);
  expect(order.status).toBe('confirmed');
  expect(order.payment.status).toBe('simulated_paid');
  await expectOrderCounts(orderNumber, { attempts: 1 });
  expect((await Product.findById(productId).lean()).reserved).toBe(1);
});
