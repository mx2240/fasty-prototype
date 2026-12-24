import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { createApp } from '../src/app.js';
import { memoryStore } from '../src/repositories/memoryStore.js';
import { DEFAULT_THEME_ID } from '../../shared/themePresets.js';

let server;
let baseUrl;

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
  const result = await request('/auth/demo-login', {
    method: 'POST',
    body: { email }
  });
  assert.equal(result.status, 200);
  return result.payload.data.demoToken;
}

before(async () => {
  const app = createApp();
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => {
  memoryStore.reset();
});

describe('foundation API remains intact', () => {
  it('returns health status and prototype flags', async () => {
    const { status, payload } = await request('/health');
    assert.equal(status, 200);
    assert.equal(payload.success, true);
    assert.equal(payload.data.status, 'ok');
    assert.equal(payload.data.databaseMode, 'memory');
    assert.equal(payload.data.simulatedPayments, true);
    assert.ok(payload.data.implementedModules.includes('customer-storefront'));
  });

  it('returns the 12 sample products, categories and a product by id or slug', async () => {
    const catalogue = await request('/catalog');
    assert.equal(catalogue.status, 200);
    assert.equal(catalogue.payload.data.length, 12);
    assert.equal(catalogue.payload.meta.currency, 'GHS');

    const categories = await request('/catalog/categories');
    assert.equal(categories.status, 200);
    assert.equal(categories.payload.data.length, 6);

    const byId = await request('/catalog/prd-plantain');
    assert.equal(byId.status, 200);
    assert.equal(byId.payload.data.name, 'Ripe Plantain');

    const bySlug = await request('/catalog/ripe-plantain');
    assert.equal(bySlug.status, 200);
    assert.equal(bySlug.payload.data.id, 'prd-plantain');

    const filtered = await request('/catalog?category=Fresh%20Produce&search=tomato');
    assert.equal(filtered.status, 200);
    assert.equal(filtered.payload.data.length, 1);
    assert.equal(filtered.payload.data[0].id, 'prd-tomatoes');

    const missing = await request('/catalog/does-not-exist');
    assert.equal(missing.status, 404);
  });

  it('preserves simulated demo login, me and logout', async () => {
    const users = await request('/auth/demo-users');
    assert.equal(users.status, 200);
    assert.equal(users.payload.data.length, 4);

    const token = await demoLogin('customer.demo@fasty.example');
    const me = await request('/auth/me', { token });
    assert.equal(me.status, 200);
    assert.equal(me.payload.data.role, 'customer');

    const logout = await request('/auth/demo-logout', { method: 'POST', token });
    assert.equal(logout.status, 200);
    const afterLogout = await request('/auth/me', { token });
    assert.equal(afterLogout.status, 401);
  });

  it('preserves theme presets and admin-only theme saving', async () => {
    const theme = await request('/theme');
    assert.equal(theme.status, 200);
    assert.equal(theme.payload.data.active.themeId, DEFAULT_THEME_ID);
    assert.equal(theme.payload.data.presets.length, 4);

    const unauthenticated = await request('/theme', {
      method: 'PUT',
      body: { themeId: 'fresh-green' }
    });
    assert.equal(unauthenticated.status, 401);

    const customerToken = await demoLogin('customer.demo@fasty.example');
    const forbidden = await request('/theme', {
      method: 'PUT',
      token: customerToken,
      body: { themeId: 'fresh-green' }
    });
    assert.equal(forbidden.status, 403);

    const adminToken = await demoLogin('admin.demo@fasty.example');
    const saved = await request('/theme', {
      method: 'PUT',
      token: adminToken,
      body: { themeId: 'ocean-blue' }
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.payload.data.themeId, 'ocean-blue');
    assert.equal((await request('/theme')).payload.data.active.themeId, 'ocean-blue');
  });
});

describe('checkout config and simulated orders', () => {
  const validOrder = {
    customerName: 'Kwame Mensah (Sample)',
    customerPhone: '000-000-0000',
    fulfilmentMethod: 'delivery',
    deliveryArea: 'Adum, Kumasi',
    deliveryAddress: 'Sample Street, Adum (fictional)',
    notes: 'Demo note',
    paymentMethod: 'momo_mtn_simulated',
    items: [
      { productId: 'prd-plantain', quantity: 2 },
      { productId: 'prd-tomatoes', quantity: 1 }
    ]
  };

  it('exposes demo delivery fee, sample areas and simulated payment methods', async () => {
    const { status, payload } = await request('/orders/config');
    assert.equal(status, 200);
    assert.equal(payload.data.deliveryFeeGhs, 12);
    assert.equal(payload.data.pickupFeeGhs, 0);
    assert.ok(payload.data.sampleDeliveryAreas.includes('Adum, Kumasi'));
    assert.equal(payload.data.paymentMethods.length, 4);
    assert.match(payload.data.prototypeNotice, /Prototype checkout/);
  });

  it('validates required fields and delivery details', async () => {
    const empty = await request('/orders', { method: 'POST', body: {} });
    assert.equal(empty.status, 400);
    assert.equal(empty.payload.success, false);
    assert.ok(empty.payload.error.details.length > 0);

    const missingAddress = await request('/orders', {
      method: 'POST',
      body: { ...validOrder, deliveryAddress: '' }
    });
    assert.equal(missingAddress.status, 400);
    assert.ok(
      missingAddress.payload.error.details.some((detail) => detail.path === 'body.deliveryAddress')
    );

    const badPhone = await request('/orders', {
      method: 'POST',
      body: { ...validOrder, customerPhone: 'not-a-phone' }
    });
    assert.equal(badPhone.status, 400);
  });

  it('ignores client-supplied prices/totals and calculates authoritative server totals', async () => {
    const tampered = await request('/orders', {
      method: 'POST',
      body: {
        ...validOrder,
        subtotalGhs: 0.01,
        deliveryFeeGhs: 0,
        totalGhs: 0.01,
        customerId: 'admin',
        payment: { status: 'paid' },
        items: [
          { productId: 'prd-plantain', quantity: 2, unitPriceGhs: 0.01 },
          { productId: 'prd-tomatoes', quantity: 1, unitPriceGhs: 0.01 }
        ]
      }
    });

    assert.equal(tampered.status, 201);
    const order = tampered.payload.data;
    assert.match(order.orderNumber, /^FST-\d{8}-[A-F0-9]{6}$/);
    assert.equal(order.customerId, 'guest-prototype');
    assert.equal(order.isPrototype, true);
    assert.equal(order.status, 'placed');
    assert.equal(order.items.length, 2);
    assert.equal(order.items[0].unitPriceGhs, 18.5);
    assert.equal(order.items[0].lineTotalGhs, 37);
    assert.equal(order.subtotalGhs, 53);
    assert.equal(order.deliveryFeeGhs, 12);
    assert.equal(order.totalGhs, 65);
    assert.equal(order.payment.simulated, true);
    assert.equal(order.payment.status, 'simulated_paid');
    assert.match(order.payment.reference, /^SIM-[A-F0-9]{8}$/);

    const fetched = await request(`/orders/${order.orderNumber}`);
    assert.equal(fetched.status, 200);
    assert.equal(fetched.payload.data.totalGhs, 65);
    assert.equal(fetched.payload.meta.simulated, true);
  });

  it('generates unique order references and supports demo sessions', async () => {
    const token = await demoLogin('customer.demo@fasty.example');
    const first = await request('/orders', { method: 'POST', body: { ...validOrder, demoToken: token } });
    const second = await request('/orders', { method: 'POST', body: { ...validOrder, demoToken: token } });
    assert.equal(first.status, 201);
    assert.equal(second.status, 201);
    assert.notEqual(first.payload.data.orderNumber, second.payload.data.orderNumber);
    assert.equal(first.payload.data.customerId, 'usr-customer');
    assert.equal(first.payload.data.customerName, validOrder.customerName);
  });

  it('charges no demo delivery fee for pickup and marks cash on delivery as simulated pending', async () => {
    const { status, payload } = await request('/orders', {
      method: 'POST',
      body: {
        ...validOrder,
        fulfilmentMethod: 'pickup',
        deliveryArea: '',
        deliveryAddress: '',
        paymentMethod: 'cash_on_delivery_simulated'
      }
    });
    assert.equal(status, 201);
    assert.equal(payload.data.deliveryFeeGhs, 0);
    assert.equal(payload.data.totalGhs, 53);
    assert.equal(payload.data.payment.status, 'simulated_pending');
  });

  it('rejects unknown products, out-of-stock quantities and invalid references', async () => {
    const unknown = await request('/orders', {
      method: 'POST',
      body: { ...validOrder, items: [{ productId: 'prd-unknown', quantity: 1 }] }
    });
    assert.equal(unknown.status, 400);

    const tooMany = await request('/orders', {
      method: 'POST',
      body: { ...validOrder, items: [{ productId: 'prd-plantain', quantity: 999 }] }
    });
    assert.equal(tooMany.status, 400);

    const badReference = await request('/orders/NOT-A-REFERENCE');
    assert.equal(badReference.status, 400);

    const missingReference = await request('/orders/FST-20261224-ABCDEF');
    assert.equal(missingReference.status, 404);
  });
});
