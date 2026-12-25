import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { createApp } from '../src/app.js';
import { memoryStore } from '../src/repositories/memoryStore.js';
import { Promotion } from '../src/models/Promotion.js';
import { ApiError } from '../src/utils/ApiError.js';

let server;
let baseUrl;
let adminToken;

async function request(path, { method = 'GET', body, token } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers['x-demo-token'] = token;
  const response = await fetch(`${baseUrl}/api/v1${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const payload = await response.json();
  return { status: response.status, payload };
}

async function demoLogin(email) {
  const result = await request('/auth/demo-login', { method: 'POST', body: { email } });
  assert.equal(result.status, 200);
  return result.payload.data.demoToken;
}

const validOrder = {
  customerName: 'Kwame Mensah (Sample)',
  customerPhone: '000-000-0000',
  fulfilmentMethod: 'delivery',
  deliveryArea: 'Adum',
  deliveryAddress: 'Sample Street, Adum',
  paymentMethod: 'momo_mtn_simulated',
  items: [{ productId: 'prd-rice', quantity: 1 }]
};

before(async () => {
  memoryStore.reset();
  const app = createApp();
  server = await new Promise((resolve) => {
    const listener = app.listen(0, () => resolve(listener));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  adminToken = await demoLogin('admin.demo@fasty.example');
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(async () => {
  memoryStore.reset();
  adminToken = await demoLogin('admin.demo@fasty.example');
});

describe('promotion model validation hook (MongoDB compatibility)', () => {
  it('validates without requiring an unsupported next callback', async () => {
    const valid = new Promotion({
      code: 'MODEL10',
      title: 'Model test',
      discountType: 'coupon',
      value: 10,
      startDate: new Date('2030-01-01'),
      endDate: new Date('2030-02-01')
    });
    await valid.validate();
    assert.equal(valid.code, 'MODEL10');
  });

  it('throws ApiError 400 for invalid promotion rules', async () => {
    const missingCode = new Promotion({
      title: 'No code',
      discountType: 'coupon',
      value: 0,
      startDate: new Date('2030-01-01'),
      endDate: new Date('2030-02-01')
    });
    await assert.rejects(() => missingCode.validate(), (err) =>
      err instanceof ApiError && err.statusCode === 400
    );

    const badPercentage = new Promotion({
      title: 'Too much',
      discountType: 'percentage',
      value: 101,
      startDate: new Date('2030-01-01'),
      endDate: new Date('2030-02-01')
    });
    await assert.rejects(() => badPercentage.validate(), (err) =>
      err instanceof ApiError && err.statusCode === 400
    );

    const badDates = new Promotion({
      title: 'Reversed',
      discountType: 'fixed',
      value: 5,
      startDate: new Date('2030-02-01'),
      endDate: new Date('2030-01-01')
    });
    await assert.rejects(() => badDates.validate(), (err) =>
      err instanceof ApiError && err.statusCode === 400
    );
  });
});

describe('admin promotions persistence and validation', () => {
  const base = { title: 'Save test', startDate: '2020-01-01', endDate: '2099-01-01' };

  it('creates multiple code-less promotions, normalizes codes and returns clear validation errors', async () => {
    const first = await request('/admin/promotions', {
      method: 'POST', token: adminToken,
      body: { ...base, discountType: 'fixed', value: 5 }
    });
    assert.equal(first.status, 201);

    const second = await request('/admin/promotions', {
      method: 'POST', token: adminToken,
      body: { ...base, title: 'Second', discountType: 'percentage', value: 12 }
    });
    assert.equal(second.status, 201);

    const coupon = await request('/admin/promotions', {
      method: 'POST', token: adminToken,
      body: { ...base, title: 'Coupon', discountType: 'coupon', value: 8, code: ' save15 ', usageLimit: 2 }
    });
    assert.equal(coupon.status, 201);
    assert.equal(coupon.payload.data.code, 'SAVE15');
    assert.equal(coupon.payload.data.usageLimit, 2);

    const duplicate = await request('/admin/promotions', {
      method: 'POST', token: adminToken,
      body: { ...base, discountType: 'coupon', value: 8, code: 'save15' }
    });
    assert.equal(duplicate.status, 409);
    assert.match(duplicate.payload.error.message, /already exists/i);

    const badDate = await request('/admin/promotions', {
      method: 'POST', token: adminToken,
      body: { ...base, startDate: '2030-03-01', endDate: '2030-02-01', discountType: 'fixed', value: 5 }
    });
    assert.equal(badDate.status, 400);
    assert.ok(badDate.payload.error.details.some((d) => d.message.includes('End date')));

    const invalidLimit = await request('/admin/promotions', {
      method: 'POST', token: adminToken,
      body: { ...base, discountType: 'coupon', value: 5, code: 'LIMIT0', usageLimit: 0 }
    });
    assert.equal(invalidLimit.status, 400);
  });

  it('persists active state across updates, toggles and storefront filtering', async () => {
    const created = await request('/admin/promotions', {
      method: 'POST', token: adminToken,
      body: { ...base, discountType: 'coupon', value: 5, code: 'TOGGLE5', isActive: true }
    });
    assert.equal(created.status, 201);
    const id = created.payload.data.id;

    const patch = await request(`/admin/promotions/${id}`, {
      method: 'PATCH', token: adminToken, body: { isActive: false }
    });
    assert.equal(patch.status, 200);
    assert.equal(patch.payload.data.isActive, false);

    const persisted = await request(`/admin/promotions/${id}`, { token: adminToken });
    assert.equal(persisted.payload.data.isActive, false);
    const storefront = await request('/catalog/promotions');
    assert.equal(storefront.status, 200);
    assert.ok(!storefront.payload.data.some((p) => p.code === 'TOGGLE5'));

    const toggled = await request(`/admin/promotions/${id}/toggle`, { method: 'POST', token: adminToken });
    assert.equal(toggled.status, 200);
    assert.equal(toggled.payload.data.isActive, true);
    const storefrontAfter = await request('/catalog/promotions');
    assert.ok(storefrontAfter.payload.data.some((p) => p.code === 'TOGGLE5'));
  });

  it('excludes expired and future promotions from the storefront', async () => {
    const expired = await request('/admin/promotions', {
      method: 'POST', token: adminToken,
      body: {
        title: 'Old', discountType: 'coupon', value: 5, code: 'OLD5', isActive: true,
        startDate: '2020-01-01', endDate: '2020-02-01'
      }
    });
    assert.equal(expired.status, 201);

    const future = await request('/admin/promotions', {
      method: 'POST', token: adminToken,
      body: {
        title: 'Future', discountType: 'coupon', value: 5, code: 'FUTURE5', isActive: true,
        startDate: '2099-01-01', endDate: '2099-02-01'
      }
    });
    assert.equal(future.status, 201);

    const storefront = await request('/catalog/promotions');
    assert.ok(storefront.payload.data.every((p) => p.code !== 'OLD5' && p.code !== 'FUTURE5'));
    assert.ok(storefront.payload.data.every((p) => p.isActive === true));
  });
});

describe('admin banners persistence and safe fields', () => {
  const base = { title: 'Banner test', startDate: '2020-01-01', endDate: '2099-01-01' };

  it('validates image URLs, safe destinations and small embedded images', async () => {
    const withUrl = await request('/admin/banners', {
      method: 'POST', token: adminToken,
      body: {
        ...base,
        image: 'https://example.com/banner.jpg',
        destination: '/shop',
        isActive: true,
        order: 0
      }
    });
    assert.equal(withUrl.status, 201);
    assert.equal(withUrl.payload.data.image, 'https://example.com/banner.jpg');

    const withUploadedImage = await request('/admin/banners', {
      method: 'POST', token: adminToken,
      body: {
        ...base,
        title: 'Embedded image',
        image: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        destination: 'https://example.com/offers'
      }
    });
    assert.equal(withUploadedImage.status, 201);

    for (const image of ['javascript:alert(1)', 'data:text/html;base64,PHNjcmlwdD4=', 'ftp://example.com/a.png']) {
      const bad = await request('/admin/banners', {
        method: 'POST', token: adminToken, body: { ...base, image }
      });
      assert.equal(bad.status, 400, `Expected image ${image} to be rejected`);
      assert.ok(bad.payload.error.details.some((d) => /image/i.test(d.message)));
    }

    for (const destination of ['javascript:alert(1)', '//evil.example.com', 'data:text/html,x']) {
      const bad = await request('/admin/banners', {
        method: 'POST', token: adminToken, body: { ...base, destination }
      });
      assert.equal(bad.status, 400, `Expected destination ${destination} to be rejected`);
    }
  });

  it('persists explicit activate/deactivate and exposes only active in-window banners', async () => {
    const created = await request('/admin/banners', {
      method: 'POST', token: adminToken,
      body: { ...base, isActive: true, order: 0 }
    });
    assert.equal(created.status, 201);
    const id = created.payload.data.id;

    const storefrontBefore = await request('/catalog/banners');
    assert.ok(storefrontBefore.payload.data.some((b) => b.id === id));

    const deactivate = await request(`/admin/banners/${id}`, {
      method: 'PATCH', token: adminToken, body: { isActive: false }
    });
    assert.equal(deactivate.status, 200);
    assert.equal(deactivate.payload.data.isActive, false);

    const stored = await request(`/admin/banners/${id}`, { token: adminToken });
    assert.equal(stored.payload.data.isActive, false);
    const storefrontAfter = await request('/catalog/banners');
    assert.ok(!storefrontAfter.payload.data.some((b) => b.id === id));

    const reactivate = await request(`/admin/banners/${id}/toggle`, { method: 'POST', token: adminToken });
    assert.equal(reactivate.status, 200);
    assert.equal(reactivate.payload.data.isActive, true);

    const expired = await request('/admin/banners', {
      method: 'POST', token: adminToken,
      body: { ...base, title: 'Expired', startDate: '2020-01-01', endDate: '2020-02-01', isActive: true }
    });
    assert.equal(expired.status, 201);
    const storefrontFinal = await request('/catalog/banners');
    assert.ok(storefrontFinal.payload.data.every((b) => b.isActive === true && new Date(b.endDate).getTime() >= Date.now()));
  });
});

describe('checkout promo codes and server-authoritative discounts', () => {
  it('validates active promotions against code, window, minimum spend and eligibility', async () => {
    const validPercentage = await request('/orders/promo/validate', {
      method: 'POST',
      body: { code: 'welcome10', items: [{ productId: 'prd-rice', quantity: 1 }], fulfilmentMethod: 'delivery' }
    });
    assert.equal(validPercentage.status, 200);
    assert.equal(validPercentage.payload.data.code, 'WELCOME10');
    assert.equal(validPercentage.payload.data.discountAmountGhs, 7.8);

    const wrongCategory = await request('/orders/promo/validate', {
      method: 'POST',
      body: { code: 'WELCOME10', items: [{ productId: 'prd-plantain', quantity: 3 }], fulfilmentMethod: 'delivery' }
    });
    assert.equal(wrongCategory.status, 400);
    assert.match(wrongCategory.payload.error.message, /does not apply/i);

    const tooSmall = await request('/orders/promo/validate', {
      method: 'POST',
      body: { code: 'WELCOME10', items: [{ productId: 'prd-maize', quantity: 1 }], fulfilmentMethod: 'delivery' }
    });
    assert.equal(tooSmall.status, 400);
    assert.match(tooSmall.payload.error.message, /minimum order/i);

    const validCoupon = await request('/orders/promo/validate', {
      method: 'POST',
      body: { code: 'fasty24', items: [{ productId: 'prd-rice', quantity: 1 }], fulfilmentMethod: 'delivery' }
    });
    assert.equal(validCoupon.status, 200);
    assert.equal(validCoupon.payload.data.discountAmountGhs, 15);

    const unknown = await request('/orders/promo/validate', {
      method: 'POST',
      body: { code: 'NOPE', items: [{ productId: 'prd-rice', quantity: 1 }], fulfilmentMethod: 'delivery' }
    });
    assert.equal(unknown.status, 400);
    assert.match(unknown.payload.error.message, /not valid/i);
  });

  it('rejects inactive, expired and usage-limited promotions at validation and order creation', async () => {
    const created = await request('/admin/promotions', {
      method: 'POST', token: adminToken,
      body: {
        title: 'One use', discountType: 'coupon', value: 20, code: 'ONCE20', usageLimit: 1,
        isActive: true, startDate: '2020-01-01', endDate: '2099-01-01'
      }
    });
    assert.equal(created.status, 201);

    const firstOrder = await request('/orders', {
      method: 'POST',
      body: { ...validOrder, promoCode: 'once20' }
    });
    assert.equal(firstOrder.status, 201);
    assert.equal(firstOrder.payload.data.discountGhs, 20);
    assert.equal(firstOrder.payload.data.totalGhs, 70);
    assert.equal(firstOrder.payload.data.promotion.code, 'ONCE20');

    const secondOrder = await request('/orders', {
      method: 'POST',
      body: { ...validOrder, promoCode: 'ONCE20' }
    });
    assert.equal(secondOrder.status, 400);
    assert.match(secondOrder.payload.error.message, /usage limit/i);

    const expired = await request('/admin/promotions', {
      method: 'POST', token: adminToken,
      body: {
        title: 'Old', discountType: 'coupon', value: 20, code: 'OLD20', isActive: true,
        startDate: '2020-01-01', endDate: '2020-02-01'
      }
    });
    assert.equal(expired.status, 201);
    const expiredValidation = await request('/orders/promo/validate', {
      method: 'POST',
      body: { code: 'OLD20', items: [{ productId: 'prd-rice', quantity: 1 }], fulfilmentMethod: 'delivery' }
    });
    assert.equal(expiredValidation.status, 400);
    assert.match(expiredValidation.payload.error.message, /expired/i);

    const inactive = await request(`/admin/promotions/${created.payload.data.id}`, {
      method: 'PATCH', token: adminToken, body: { isActive: false }
    });
    assert.equal(inactive.status, 200);
    const inactiveOrder = await request('/orders', {
      method: 'POST', body: { ...validOrder, promoCode: 'ONCE20' }
    });
    assert.equal(inactiveOrder.status, 400);
    assert.match(inactiveOrder.payload.error.message, /not active/i);
  });

  it('ignores client-manipulated discount/total fields and persists server-calculated discount details', async () => {
    const order = await request('/orders', {
      method: 'POST',
      body: {
        ...validOrder,
        promoCode: 'WELCOME10',
        discountGhs: 999,
        totalGhs: 1,
        subtotalGhs: 1,
        promotion: { code: 'FAKE', discountAmountGhs: 999 },
        items: [{ productId: 'prd-rice', quantity: 1, unitPriceGhs: 0.01, lineTotalGhs: 0.01 }]
      }
    });
    assert.equal(order.status, 201);
    const saved = order.payload.data;
    assert.equal(saved.subtotalGhs, 78);
    assert.equal(saved.discountGhs, 7.8);
    assert.equal(saved.deliveryFeeGhs, 12);
    assert.equal(saved.totalGhs, 82.2);
    assert.equal(saved.promotion.code, 'WELCOME10');
    assert.equal(saved.promotion.promotionId, 'promo-welcome10');
    assert.equal(saved.promotion.discountAmountGhs, 7.8);
    assert.equal(saved.promotion.discountType, 'percentage');
    assert.equal(saved.promotion.value, 10);

    const fetched = await request(`/orders/${saved.orderNumber}`);
    assert.equal(fetched.status, 200);
    assert.equal(fetched.payload.data.discountGhs, 7.8);
    assert.equal(fetched.payload.data.totalGhs, 82.2);
    assert.equal(fetched.payload.data.promotion.code, 'WELCOME10');
  });

  it('rejects order creation with an invalid promo code and keeps plain orders working', async () => {
    const bad = await request('/orders', {
      method: 'POST', body: { ...validOrder, promoCode: 'HIDDEN5' }
    });
    assert.equal(bad.status, 400);
    assert.match(bad.payload.error.message, /not active/i);

    const plain = await request('/orders', { method: 'POST', body: validOrder });
    assert.equal(plain.status, 201);
    assert.equal(plain.payload.data.discountGhs, 0);
    assert.equal(plain.payload.data.totalGhs, 90);
    assert.equal(plain.payload.data.promotion?.code || '', '');
  });
});
