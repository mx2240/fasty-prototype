import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { createApp } from '../src/app.js';
import { memoryStore } from '../src/repositories/memoryStore.js';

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

let adminToken;

beforeEach(async () => {
  memoryStore.reset();
  adminToken = await demoLogin('admin.demo@fasty.example');
});

describe('admin dashboard access control', () => {
  it('returns 401 without a token', async () => {
    const { status, payload } = await request('/admin/dashboard');
    assert.equal(status, 401);
    assert.equal(payload.success, false);
  });

  it('returns 403 with a customer token', async () => {
    const token = await demoLogin('customer.demo@fasty.example');
    const { status, payload } = await request('/admin/dashboard', { token });
    assert.equal(status, 403);
    assert.equal(payload.success, false);
  });
});

describe('homepage hero settings', () => {
  it('returns defaults publicly and only permits admins to update them', async () => {
    const initial = await request('/catalog/hero');
    assert.equal(initial.status, 200);
    assert.equal(initial.payload.data.headline, 'Fresh groceries,');
    assert.equal(initial.payload.data.isActive, true);

    const unauthenticated = await request('/admin/hero', {
      method: 'PATCH',
      body: { headline: 'Unsafe update' }
    });
    assert.equal(unauthenticated.status, 401);

    const customerToken = await demoLogin('customer.demo@fasty.example');
    const forbidden = await request('/admin/hero', {
      method: 'PATCH',
      token: customerToken,
      body: { headline: 'Unsafe update' }
    });
    assert.equal(forbidden.status, 403);
  });

  it('persists partial hero updates, image references and inactive state', async () => {
    const saved = await request('/admin/hero', {
      method: 'PATCH',
      token: adminToken,
      body: {
        headline: 'A saved headline',
        image: 'https://example.com/hero.webp',
        primaryButtonDestination: '/shop?category=Fresh',
        isActive: false
      }
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.payload.data.headline, 'A saved headline');
    assert.equal(saved.payload.data.image, 'https://example.com/hero.webp');
    assert.equal(saved.payload.data.isActive, false);
    assert.equal(saved.payload.data.secondaryButtonText, 'How the demo works');

    const publicHero = await request('/catalog/hero');
    assert.equal(publicHero.status, 200);
    assert.equal(publicHero.payload.data.isActive, false);
    assert.equal(publicHero.payload.data.image, 'https://example.com/hero.webp');

    const uploaded = await request('/admin/hero', {
      method: 'PATCH',
      token: adminToken,
      body: { image: 'data:image/webp;base64,UklGRg==' }
    });
    assert.equal(uploaded.status, 200);
    assert.equal(uploaded.payload.data.image, 'data:image/webp;base64,UklGRg==');

    const badDestination = await request('/admin/hero', {
      method: 'PATCH',
      token: adminToken,
      body: { primaryButtonDestination: 'javascript:alert(1)' }
    });
    assert.equal(badDestination.status, 400);
  });
});

describe('admin dashboard', () => {
  it('returns the dashboard stats shape', async () => {
    const token = await demoLogin('admin.demo@fasty.example');
    const { status, payload } = await request('/admin/dashboard', { token });
    assert.equal(status, 200);
    assert.equal(payload.success, true);
    const data = payload.data;
    assert.ok(data.totalOrders >= 0);
    assert.ok(Number.isInteger(data.awaitingProcessing));
    assert.ok(Number.isInteger(data.inProgress));
    assert.ok(Number.isInteger(data.completed));
    assert.ok(data.totalProducts >= 0);
    assert.ok(Number.isInteger(data.lowStockCount));
    assert.ok(Array.isArray(data.recentOrders));
    assert.ok(data.recentOrders.length <= 5);
    assert.ok(Array.isArray(data.popularProducts));
    assert.ok(data.popularProducts.length <= 5);
    assert.ok(data.statusBreakdown && typeof data.statusBreakdown === 'object');
    assert.equal(payload.meta.note, 'Demo statistics are calculated from the prototype data only.');
  });
});

describe('admin products', () => {
  it('lists all products including inactive', async () => {
    const { status, payload } = await request('/admin/products', { token: adminToken });
    assert.equal(status, 200);
    assert.equal(payload.data.length, 12);
  });

  it('creates a product with defaults and an auto-generated slug', async () => {
    const { status, payload } = await request('/admin/products', {
      method: 'POST',
      token: adminToken,
      body: { name: 'Test Mango', category: 'Pantry', unit: '1 bunch', priceGhs: 4.5 }
    });
    assert.equal(status, 201);
    assert.equal(payload.success, true);
    assert.equal(payload.data.name, 'Test Mango');
    assert.equal(payload.data.slug, 'test-mango');
    assert.equal(payload.data.reserved, 0);
    assert.equal(payload.data.lowStockThreshold, 5);
    assert.equal(payload.data.image, '');
    assert.match(payload.data.barcode, /^\d{8,14}$/);
    assert.equal(payload.data.sku, '');
    assert.equal(payload.data.isActive, true);
  });

  it('rejects a duplicate slug with 409', async () => {
    const { status, payload } = await request('/admin/products', {
      method: 'POST',
      token: adminToken,
      body: { name: 'Duplicate Slug', category: 'Pantry', unit: '1 bunch', priceGhs: 4.5, slug: 'ripe-plantain' }
    });
    assert.equal(status, 409);
    assert.equal(payload.success, false);
  });

  it('validates barcode values and prevents duplicate assignments', async () => {
    const first = await request('/admin/products', {
      method: 'POST',
      token: adminToken,
      body: { name: 'Barcode Mango', category: 'Pantry', unit: 'piece', priceGhs: 4, barcode: '123' }
    });
    assert.equal(first.status, 400);
    const barcode = (await request('/catalog/prd-plantain')).payload.data.barcode;
    const duplicate = await request('/admin/products', {
      method: 'POST',
      token: adminToken,
      body: { name: 'Duplicate Barcode', category: 'Pantry', unit: 'piece', priceGhs: 4, barcode }
    });
    assert.equal(duplicate.status, 409);
  });

  it('persists image URLs and supported uploaded-image data, and rejects unsafe image values', async () => {
    const image = 'data:image/png;base64,iVBORw0KGgo=';
    const created = await request('/admin/products', {
      method: 'POST',
      token: adminToken,
      body: {
        name: 'Image Mango',
        category: 'Fresh Produce',
        unit: 'piece',
        priceGhs: 4,
        image: 'https://example.com/mango.jpg'
      }
    });
    assert.equal(created.status, 201);
    assert.equal(created.payload.data.image, 'https://example.com/mango.jpg');

    const updated = await request(`/admin/products/${created.payload.data.id}`, {
      method: 'PATCH',
      token: adminToken,
      body: { image }
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.payload.data.image, image);

    const invalid = await request('/admin/products', {
      method: 'POST',
      token: adminToken,
      body: { name: 'Bad Image', category: 'Pantry', unit: 'pack', priceGhs: 1, image: 'javascript:alert(1)' }
    });
    assert.equal(invalid.status, 400);
  });

  it('patches a product name', async () => {
    const created = await request('/admin/products', {
      method: 'POST',
      token: adminToken,
      body: { name: 'Patch Me', category: 'Staples', unit: '1 kg', priceGhs: 3 }
    });
    const id = created.payload.data.id;
    const { status, payload } = await request(`/admin/products/${id}`, {
      method: 'PATCH',
      token: adminToken,
      body: { name: 'Patched Name' }
    });
    assert.equal(status, 200);
    assert.equal(payload.data.name, 'Patched Name');
  });

  it('toggles product active state and removes it from the storefront catalog', async () => {
    const created = await request('/admin/products', {
      method: 'POST',
      token: adminToken,
      body: { name: 'Toggle Me', category: 'Staples', unit: '1 kg', priceGhs: 3 }
    });
    const id = created.payload.data.id;
    assert.equal(created.payload.data.isActive, true);

    const toggle = await request(`/admin/products/${id}/toggle`, { method: 'POST', token: adminToken });
    assert.equal(toggle.status, 200);
    assert.equal(toggle.payload.data.isActive, false);

    const catalog = await request('/catalog');
    assert.ok(!catalog.payload.data.some((p) => p.id === id));

    const adminList = await request('/admin/products', { token: adminToken });
    assert.ok(adminList.payload.data.some((p) => p.id === id));

    const reactivate = await request(`/admin/products/${id}/toggle`, { method: 'POST', token: adminToken });
    assert.equal(reactivate.status, 200);
    assert.equal(reactivate.payload.data.isActive, true);
    const catalogAgain = await request('/catalog');
    assert.ok(catalogAgain.payload.data.some((p) => p.id === id));
  });

  it('filters the admin product list by search and category', async () => {
    const search = await request('/admin/products?search=plantain', { token: adminToken });
    assert.equal(search.status, 200);
    assert.equal(search.payload.data.length, 1);
    assert.equal(search.payload.data[0].id, 'prd-plantain');

    const category = await request('/admin/products?category=Staples', { token: adminToken });
    assert.equal(category.payload.data.length, 2);
  });
});

describe('admin inventory', () => {
  it('lists products with availability', async () => {
    const { status, payload } = await request('/admin/inventory', { token: adminToken });
    assert.equal(status, 200);
    assert.ok(payload.data.length >= 12);
    const first = payload.data[0];
    assert.ok('available' in first);
    assert.ok('status' in first);
    assert.ok('reserved' in first);
    assert.ok('lowStock' in first);
    assert.ok('lowStockThreshold' in first);

    const search = await request('/admin/inventory?search=mango', { token: adminToken });
    assert.equal(search.payload.data.length, 0);
  });

  it('adjusts stock with reserved and negative checks', async () => {
    const created = await request('/admin/products', {
      method: 'POST',
      token: adminToken,
      body: { name: 'Milk', category: 'Beverages', unit: '1 litre', priceGhs: 2, stock: 10, reserved: 2 }
    });
    const id = created.payload.data.id;

    const reduce = await request(`/admin/inventory/${id}/adjust`, {
      method: 'POST',
      token: adminToken,
      body: { quantity: -5, reason: 'sample damage' }
    });
    assert.equal(reduce.status, 200);
    assert.equal(reduce.payload.data.stock, 5);
    assert.equal(reduce.payload.data.available, 3);

    const belowReserved = await request(`/admin/inventory/${id}/adjust`, {
      method: 'POST',
      token: adminToken,
      body: { quantity: -4, reason: 'too much damage' }
    });
    assert.equal(belowReserved.status, 400);
    assert.equal(belowReserved.payload.error.message, 'Cannot reduce stock below the reserved quantity');

    const negative = await request(`/admin/inventory/${id}/adjust`, {
      method: 'POST',
      token: adminToken,
      body: { quantity: -6, reason: 'destroyed' }
    });
    assert.equal(negative.status, 400);
    assert.equal(negative.payload.error.message, 'Stock cannot go negative');

    const missing = await request('/admin/inventory/prd-unknown/adjust', {
      method: 'POST',
      token: adminToken,
      body: { quantity: 1, reason: 'x' }
    });
    assert.equal(missing.status, 404);

    const movements = await request(`/admin/inventory/${id}/movements`, { token: adminToken });
    assert.equal(movements.status, 200);
    assert.equal(movements.payload.data.length, 1);
    assert.equal(movements.payload.data[0].delta, -5);
    assert.equal(movements.payload.data[0].type, 'adjustment');
    assert.equal(movements.payload.data[0].reason, 'sample damage');
  });

  it('restocks with a positive adjustment', async () => {
    const created = await request('/admin/products', {
      method: 'POST',
      token: adminToken,
      body: { name: 'Soap', category: 'Household', unit: '2 bars', priceGhs: 1, stock: 0 }
    });
    const id = created.payload.data.id;

    const restock = await request(`/admin/inventory/${id}/adjust`, {
      method: 'POST',
      token: adminToken,
      body: { quantity: 5, reason: 'restock' }
    });
    assert.equal(restock.status, 200);
    assert.equal(restock.payload.data.stock, 5);
    assert.equal(restock.payload.data.available, 5);

    const movements = await request(`/admin/inventory/${id}/movements`, { token: adminToken });
    assert.equal(movements.payload.data[0].type, 'restock');
    assert.equal(movements.payload.data[0].delta, 5);
  });

  it('returns product detail with movements', async () => {
    const created = await request('/admin/products', {
      method: 'POST',
      token: adminToken,
      body: { name: 'Bread', category: 'Staples', unit: '1 loaf', priceGhs: 2, stock: 4 }
    });
    const id = created.payload.data.id;

    await request(`/admin/inventory/${id}/adjust`, {
      method: 'POST',
      token: adminToken,
      body: { quantity: -1, reason: 'spoilage' }
    });

    const detail = await request(`/admin/inventory/${id}`, { token: adminToken });
    assert.equal(detail.status, 200);
    assert.equal(detail.payload.data.id, id);
    assert.equal(detail.payload.data.name, 'Bread');
    assert.equal(detail.payload.data.stock, 3);
    assert.equal(detail.payload.data.movements.length, 1);
  });
});

describe('admin orders', () => {
  it('lists orders with status/search/customer filters', async () => {
    const created = await request('/orders', { method: 'POST', body: validOrder });
    assert.equal(created.status, 201);
    const order = created.payload.data;

    const placed = await request('/admin/orders?status=placed', { token: adminToken });
    assert.ok(placed.payload.data.some((o) => o.orderNumber === order.orderNumber));

    const cancelled = await request('/admin/orders?status=cancelled', { token: adminToken });
    assert.equal(cancelled.payload.data.length, 0);

    const search = await request(`/admin/orders?search=${encodeURIComponent(order.orderNumber)}`, { token: adminToken });
    assert.equal(search.payload.data.length, 1);
    assert.equal(search.payload.data[0].orderNumber, order.orderNumber);

    const customer = await request('/admin/orders?customer=Kwame', { token: adminToken });
    assert.equal(customer.payload.data.length, 1);
  });

  it('gets an order by reference', async () => {
    const created = await request('/orders', { method: 'POST', body: validOrder });
    const order = created.payload.data;
    const { status, payload } = await request(`/admin/orders/${order.orderNumber}`, { token: adminToken });
    assert.equal(status, 200);
    assert.equal(payload.data.orderNumber, order.orderNumber);
    assert.equal(payload.data.status, 'placed');
  });

  it('validates status transitions', async () => {
    const created = await request('/orders', { method: 'POST', body: validOrder });
    assert.equal(created.status, 201);
    const orderNumber = created.payload.data.orderNumber;

    const invalid = await request(`/admin/orders/${orderNumber}`, {
      method: 'PATCH',
      token: adminToken,
      body: { status: 'packing' }
    });
    assert.equal(invalid.status, 400);

    const confirm = await request(`/admin/orders/${orderNumber}`, {
      method: 'PATCH',
      token: adminToken,
      body: { status: 'confirmed' }
    });
    assert.equal(confirm.status, 200);
    assert.equal(confirm.payload.data.status, 'confirmed');

    const same = await request(`/admin/orders/${orderNumber}`, {
      method: 'PATCH',
      token: adminToken,
      body: { status: 'confirmed' } 
    });
    assert.equal(same.status, 400);

    const packing = await request(`/admin/orders/${orderNumber}`, {
      method: 'PATCH',
      token: adminToken,
      body: { status: 'packing' }
    });
    assert.equal(packing.status, 200);
    assert.equal(packing.payload.data.status, 'packing');

    const back = await request(`/admin/orders/${orderNumber}`, {
      method: 'PATCH',
      token: adminToken,
      body: { status: 'confirmed' }
    });
    assert.equal(back.status, 400);
    assert.equal(back.payload.error.message, "Invalid status transition from 'packing' to 'confirmed'");
  });

  it('refuses manual admin progression to out_for_delivery and delivered', async () => {
    const created = await request('/orders', { method: 'POST', body: validOrder });
    assert.equal(created.status, 201);
    const orderNumber = created.payload.data.orderNumber;
    const fulfilmentMessage = 'Use the existing warehouse and rider fulfilment workflows to commit or progress delivery';

    // Both delivery states are rider-controlled and must be rejected with the
    // existing fulfilment-workflow 400, regardless of the current status.
    const outForDelivery = await request(`/admin/orders/${orderNumber}`, {
      method: 'PATCH',
      token: adminToken,
      body: { status: 'out_for_delivery' }
    });
    assert.equal(outForDelivery.status, 400);
    assert.equal(outForDelivery.payload.error.message, fulfilmentMessage);

    const delivered = await request(`/admin/orders/${orderNumber}`, {
      method: 'PATCH',
      token: adminToken,
      body: { status: 'delivered' }
    });
    assert.equal(delivered.status, 400);
    assert.equal(delivered.payload.error.message, fulfilmentMessage);

    // Rejected attempts must not partially update the order.
    const afterRejections = await request(`/admin/orders/${orderNumber}`, { token: adminToken });
    assert.equal(afterRejections.status, 200);
    assert.equal(afterRejections.payload.data.status, 'placed');

    // The guard also holds once the rider workflow has genuinely reached
    // out_for_delivery: the admin still cannot commit delivery manually.
    const record = memoryStore.orders.find((item) => item.orderNumber === orderNumber);
    record.status = 'out_for_delivery';
    record.rider = { ...(record.rider || {}), status: 'collected' };

    const deliveredWhileOutForDelivery = await request(`/admin/orders/${orderNumber}`, {
      method: 'PATCH',
      token: adminToken,
      body: { status: 'delivered' }
    });
    assert.equal(deliveredWhileOutForDelivery.status, 400);
    assert.equal(deliveredWhileOutForDelivery.payload.error.message, fulfilmentMessage);

    const unchanged = await request(`/admin/orders/${orderNumber}`, { token: adminToken });
    assert.equal(unchanged.payload.data.status, 'out_for_delivery');
  });

  it('rejects stage payloads and persists the validated status field', async () => {
    const created = await request('/orders', { method: 'POST', body: validOrder });
    assert.equal(created.status, 201);
    const orderNumber = created.payload.data.orderNumber;

    const wrongField = await request(`/admin/orders/${orderNumber}`, {
      method: 'PATCH',
      token: adminToken,
      body: { stage: 'confirmed' }
    });
    assert.equal(wrongField.status, 400);
    assert.equal(wrongField.payload.error.message, 'Validation failed');

    const updated = await request(`/admin/orders/${orderNumber}`, {
      method: 'PATCH',
      token: adminToken,
      body: { status: 'confirmed' }
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.payload.data.status, 'confirmed');

    const fetched = await request(`/admin/orders/${orderNumber}`, { token: adminToken });
    assert.equal(fetched.payload.data.status, 'confirmed');
  });
});

describe('admin promotions', () => {
  const base = { title: 'Sale', startDate: '2030-01-01T00:00:00Z', endDate: '2030-02-01T00:00:00Z' };

  it('creates fixed, percentage and coupon promotions; rejects invalid ones', async () => {
    const fixed = await request('/admin/promotions', {
      method: 'POST',
      token: adminToken,
      body: { ...base, discountType: 'fixed', value: 10 }
    });
    assert.equal(fixed.status, 201);

    const percentage = await request('/admin/promotions', {
      method: 'POST',
      token: adminToken,
      body: { ...base, discountType: 'percentage', value: 15 }
    });
    assert.equal(percentage.status, 201);

    const coupon = await request('/admin/promotions', {
      method: 'POST',
      token: adminToken,
      body: { ...base, discountType: 'coupon', value: 0, code: 'SAVE20' }
    });
    assert.equal(coupon.status, 201);
    assert.equal(coupon.payload.data.code, 'SAVE20');

    const noCode = await request('/admin/promotions', {
      method: 'POST',
      token: adminToken,
      body: { ...base, discountType: 'coupon', value: 0 }
    });
    assert.equal(noCode.status, 400);

    const badCode = await request('/admin/promotions', {
      method: 'POST',
      token: adminToken,
      body: { ...base, discountType: 'coupon', value: 0, code: 'bad code!' }
    });
    assert.equal(badCode.status, 400);

    const badPercentage = await request('/admin/promotions', {
      method: 'POST',
      token: adminToken,
      body: { ...base, discountType: 'percentage', value: 150 }
    });
    assert.equal(badPercentage.status, 400);
  });

  it('lists promotions and toggles one', async () => {
    const list = await request('/admin/promotions', { token: adminToken });
    assert.equal(list.status, 200);
    assert.ok(list.payload.data.length >= 3);
    assert.ok(list.payload.data.some((p) => p.code === 'WELCOME10'));

    const target = list.payload.data.find((p) => p.code === 'WELCOME10');
    const toggle = await request(`/admin/promotions/${target.id}/toggle`, { method: 'POST', token: adminToken });
    assert.equal(toggle.status, 200);
    assert.equal(toggle.payload.data.isActive, false);

    const afterToggle = await request('/admin/promotions', { token: adminToken });
    const found = afterToggle.payload.data.find((p) => p.code === 'WELCOME10');
    assert.equal(found.isActive, false);
  });

  it('gets a promotion by id', async () => {
    const list = await request('/admin/promotions', { token: adminToken });
    const target = list.payload.data[0];
    const detail = await request(`/admin/promotions/${target.id}`, { token: adminToken });
    assert.equal(detail.status, 200);
    assert.equal(detail.payload.data.id, target.id);
  });
});

describe('admin banners', () => {
  it('creates, lists and toggles banners', async () => {
    const created = await request('/admin/banners', {
      method: 'POST',
      token: adminToken,
      body: { title: 'Weekend Deal', startDate: '2030-01-01T00:00:00Z', endDate: '2030-02-01T00:00:00Z' }
    });
    assert.equal(created.status, 201);
    assert.equal(created.payload.data.title, 'Weekend Deal');

    const list = await request('/admin/banners', { token: adminToken });
    assert.equal(list.status, 200);
    assert.ok(list.payload.data.length >= 1);
    assert.ok(list.payload.data.some((b) => b.title === 'Weekend Deal'));

    const target = list.payload.data.find((b) => b.title === 'Weekend Deal');
    const toggle = await request(`/admin/banners/${target.id}/toggle`, { method: 'POST', token: adminToken });
    assert.equal(toggle.status, 200);
    assert.equal(toggle.payload.data.isActive, true);
  });

  it('exposes only active, non-expired banners on the storefront', async () => {
    const res = await request('/catalog/banners');
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.payload.data));
    assert.ok(res.payload.data.length >= 1);
    assert.ok(res.payload.data.every((b) => b.isActive === true));
  });
});

describe('admin users', () => {
  it('lists all users including inactive', async () => {
    const list = await request('/admin/users', { token: adminToken });
    assert.equal(list.status, 200);
    assert.equal(list.payload.data.length, 5);

    const patch = await request('/admin/users/usr-warehouse', {
      method: 'PATCH',
      token: adminToken,
      body: { isActive: false }
    });
    assert.equal(patch.status, 200);
    assert.equal(patch.payload.data.isActive, false);

    const after = await request('/admin/users', { token: adminToken });
    assert.equal(after.payload.data.length, 5);

    const login = await request('/auth/demo-login', {
      method: 'POST',
      body: { email: 'warehouse.demo@fasty.example' }
    });
    assert.equal(login.status, 404);
  });

  it('cannot deactivate the current admin', async () => {
    const token = await demoLogin('admin.demo@fasty.example');
    const res = await request('/admin/users/usr-admin', {
      method: 'PATCH',
      token,
      body: { isActive: false }
    });
    assert.equal(res.status, 400);
  });
});

describe('admin settings', () => {
  it('gets and patches store settings', async () => {
    const get = await request('/admin/settings', { token: adminToken });
    assert.equal(get.status, 200);
    assert.equal(get.payload.data.storeName, 'FASTY Prototype');
    assert.equal(get.payload.data.currency, 'GHS');
    assert.equal(get.payload.data.deliveryFeeGhs, 12);
    assert.equal(get.payload.data.isOpen, true);

    const patch = await request('/admin/settings', {
      method: 'PATCH',
      token: adminToken,
      body: { storeName: 'FASTY Admin', deliveryFeeGhs: 20 }
    });
    assert.equal(patch.status, 200);
    assert.equal(patch.payload.data.storeName, 'FASTY Admin');
    assert.equal(patch.payload.data.deliveryFeeGhs, 20);

    const after = await request('/admin/settings', { token: adminToken });
    assert.equal(after.payload.data.storeName, 'FASTY Admin');
  });
});
