import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { after, before, beforeEach, describe, it } from 'node:test';
import {
  isValidBannerDestination,
  isValidBannerImage,
  resolveBannerLink,
  validateBannerForm,
  isValidHeroDestination,
  resolveHeroLink
} from '../src/utils/bannerValidation.js';
import {
  buildPromotionPayload,
  validatePromotionForm
} from '../src/utils/promotionValidation.js';

const require = createRequire(import.meta.url);
const esbuild = require('esbuild');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'node_modules', '.cache', 'fasty-ssr');
const bundlePath = join(outDir, 'banners-promotions-harness.mjs');

function createMemoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key)
  };
}

const EMPTY_BANNER = {
  title: 'Fresh deals',
  description: 'Sample',
  image: '',
  ctaText: '',
  destination: '',
  startDate: '2020-01-01',
  endDate: '2099-01-01',
  isActive: true
};

const EMPTY_PROMOTION = {
  code: '',
  title: 'Weekend deal',
  description: '',
  discountType: 'fixed',
  value: '10',
  minOrderValueGhs: '',
  usageLimit: '',
  categories: '',
  productIds: '',
  startDate: '2020-01-01',
  endDate: '2099-01-01',
  isActive: true
};

describe('banner image and destination safety', () => {
  it('accepts http(s) URLs, safe internal paths and small PNG/JPEG/WebP uploads', () => {
    assert.equal(isValidBannerImage('https://example.com/banner.jpg'), true);
    assert.equal(isValidBannerImage('http://example.com/banner.png'), true);
    assert.equal(isValidBannerImage(''), true);
    assert.equal(isValidBannerImage('data:image/png;base64,iVBORw0KGgo='), true);
    assert.equal(isValidBannerImage('data:image/webp;base64,UklGRg=='), true);
    assert.equal(isValidBannerDestination('/shop'), true);
    assert.equal(isValidBannerDestination('https://example.com/offer'), true);
    assert.equal(isValidBannerDestination(''), true);
  });

  it('rejects unsafe image sources and destinations', () => {
    for (const image of [
      'javascript:alert(1)',
      'data:text/html;base64,PHNjcmlwdD4=',
      'data:image/svg+xml;base64,PHN2Zz4=',
      'ftp://example.com/banner.png',
      'not a url'
    ]) {
      assert.equal(isValidBannerImage(image), false, image);
    }
    for (const destination of ['javascript:alert(1)', '//evil.example.com', 'data:text/html,x']) {
      assert.equal(isValidBannerDestination(destination), false, destination);
      assert.equal(resolveBannerLink(destination), null, destination);
    }
    assert.equal(resolveBannerLink(''), null);
    assert.equal(resolveBannerLink(null), null);
  });

  it('resolves internal routes and external destinations separately', () => {
    assert.deepEqual(resolveBannerLink('/shop?category=Fresh'), {
      kind: 'internal',
      href: '/shop?category=Fresh'
    });
    assert.deepEqual(resolveBannerLink('https://example.com/deals'), {
      kind: 'external',
      href: 'https://example.com/deals'
    });
  });

  it('blocks save when dates, image load or destination are invalid', () => {
    assert.deepEqual(validateBannerForm(EMPTY_BANNER), {});
    assert.ok(validateBannerForm({ ...EMPTY_BANNER, startDate: '2030-05-01', endDate: '2030-04-01' }).endDate);
    assert.ok(validateBannerForm({ ...EMPTY_BANNER, image: 'javascript:alert(1)' }).image);
    assert.ok(validateBannerForm(EMPTY_BANNER, 'error').image);
    assert.ok(validateBannerForm({ ...EMPTY_BANNER, destination: 'javascript:alert(1)' }).destination);
  });
});

describe('homepage hero destination safety', () => {
  it('allows internal paths, anchors and http(s), but rejects unsafe protocols', () => {
    assert.equal(isValidHeroDestination('/shop'), true);
    assert.equal(isValidHeroDestination('#demo-flow'), true);
    assert.equal(isValidHeroDestination('https://example.com'), true);
    assert.equal(isValidHeroDestination('javascript:alert(1)'), false);
    assert.deepEqual(resolveHeroLink('#demo-flow'), { kind: 'internal', href: '#demo-flow' });
    assert.equal(resolveHeroLink('javascript:alert(1)'), null);
  });
});

describe('admin promotion form validation and payload', () => {
  it('requires dates, coupon code and valid numeric fields', () => {
    assert.deepEqual(validatePromotionForm(EMPTY_PROMOTION), {});
    assert.ok(validatePromotionForm({ ...EMPTY_PROMOTION, startDate: '' }).startDate);
    assert.ok(validatePromotionForm({ ...EMPTY_PROMOTION, endDate: '' }).endDate);
    assert.ok(validatePromotionForm({ ...EMPTY_PROMOTION, startDate: '2030-05-01', endDate: '2030-04-01' }).endDate);
    assert.ok(validatePromotionForm({ ...EMPTY_PROMOTION, discountType: 'coupon', code: '' }).code);
    assert.ok(validatePromotionForm({ ...EMPTY_PROMOTION, code: 'BAD CODE' }).code);
    assert.ok(validatePromotionForm({ ...EMPTY_PROMOTION, usageLimit: '0' }).usageLimit);
    assert.ok(validatePromotionForm({ ...EMPTY_PROMOTION, discountType: 'percentage', value: '120' }).value);
  });

  it('normalizes promo codes and clears usage limit on edit', () => {
    const created = buildPromotionPayload({
      ...EMPTY_PROMOTION,
      discountType: 'coupon',
      code: ' save20 ',
      usageLimit: '3'
    }, false);
    assert.equal(created.code, 'SAVE20');
    assert.equal(created.usageLimit, 3);
    assert.equal(created.title, 'Weekend deal');

    const edited = buildPromotionPayload({ ...EMPTY_PROMOTION, code: '', usageLimit: '' }, true);
    assert.equal(edited.code, undefined);
    assert.equal(edited.usageLimit, null);
  });
});

let renderFixture;
const originalConsoleError = console.error;

before(async () => {
  console.error = (...args) => {
    if (typeof args[0] === 'string' && args[0].includes('useLayoutEffect does nothing on the server')) return;
    originalConsoleError(...args);
  };

  mkdirSync(outDir, { recursive: true });
  await esbuild.build({
    entryPoints: [join(root, 'test', 'fixtures', 'harness.jsx')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    jsx: 'automatic',
    outfile: bundlePath,
    external: ['react', 'react-dom', 'react-dom/server', 'react-router-dom', 'lucide-react'],
    define: { 'import.meta.env.VITE_API_BASE_URL': '"/api/v1"' },
    plugins: [{
      name: 'fasty-test-doubles',
      setup(build) {
        build.onResolve({ filter: /(?:^|\/)useApi\.js$/ }, () => ({
          path: join(root, 'test', 'fixtures', 'useApiStub.js')
        }));
        build.onResolve({ filter: /context\/CartContext\.jsx$/ }, () => ({
          path: join(root, 'test', 'fixtures', 'useCartStub.js')
        }));
      }
    }]
  });

  globalThis.window = { localStorage: createMemoryStorage(), scrollTo: () => {} };
  globalThis.sessionStorage = createMemoryStorage();
  globalThis.fetch = async () => { throw new Error('SSR fixture should not perform network requests'); };
  ({ renderFixture } = await import(pathToFileURL(bundlePath).href));
});

after(() => {
  delete globalThis.__FASTY_API_DATA__;
  delete globalThis.__FASTY_CART__;
  console.error = originalConsoleError;
});

describe('storefront banners and promotions rendering', () => {
  it('renders banner images and safe destinations while hiding inactive and expired offers', () => {
    globalThis.__FASTY_API_DATA__ = {
      getHealth: { databaseMode: 'memory' },
      getProducts: [],
      getStorefrontPromotions: [
        {
          id: 'active-offer', code: 'WELCOME10', title: 'Active Offer',
          description: '10% off', discountType: 'percentage', value: 10,
          isActive: true, startDate: '2020-01-01', endDate: '2099-01-01'
        },
        {
          id: 'expired-offer', code: 'OLD5', title: 'Expired Offer',
          description: 'Old', discountType: 'fixed', value: 5,
          isActive: true, startDate: '2020-01-01', endDate: '2020-02-01'
        },
        {
          id: 'inactive-offer', code: 'OFF5', title: 'Hidden Offer',
          description: 'Inactive', discountType: 'fixed', value: 5,
          isActive: false, startDate: '2020-01-01', endDate: '2099-01-01'
        }
      ],
      getStorefrontBanners: [
        {
          id: 'internal-banner', title: 'Internal Deal', description: 'Shop now',
          image: 'https://example.com/deal.png', ctaText: 'Shop deals',
          destination: '/shop?category=Fresh+Produce',
          isActive: true, startDate: '2020-01-01', endDate: '2099-01-01'
        },
        {
          id: 'external-banner', title: 'External Deal', description: 'Visit partner',
          image: '', ctaText: 'Visit site',
          destination: 'https://example.com/offers',
          isActive: true, startDate: '2020-01-01', endDate: '2099-01-01'
        },
        {
          id: 'unsafe-banner', title: 'Unsafe Deal', description: 'Do not link',
          image: '', ctaText: 'Click me',
          destination: 'javascript:alert(1)',
          isActive: true, startDate: '2020-01-01', endDate: '2099-01-01'
        },
        {
          id: 'inactive-banner', title: 'Hidden Banner', description: 'Inactive',
          image: '', destination: '/shop',
          isActive: false, startDate: '2020-01-01', endDate: '2099-01-01'
        },
        {
          id: 'expired-banner', title: 'Expired Banner', description: 'Old',
          image: '', destination: '/shop',
          isActive: true, startDate: '2020-01-01', endDate: '2020-02-01'
        }
      ]
    };

    const html = renderFixture('home');
    assert.ok(html.includes('https://example.com/deal.png'), 'Banner image should be rendered');
    assert.ok(html.includes('Shop deals'), 'Banner CTA should be rendered');
    assert.ok(html.includes('href="/shop?category=Fresh+Produce"'), 'Internal destination should use app routing');
    assert.ok(html.includes('href="https://example.com/offers"'), 'Safe external destination should render as a link');
    assert.ok(html.includes('rel="noopener noreferrer"'), 'External link should use safe rel attributes');
    assert.ok(html.includes('10% off'), 'Active promotion should be displayed');
    assert.ok(!html.includes('Expired Offer'), 'Expired promotion must be hidden');
    assert.ok(!html.includes('Hidden Offer'), 'Inactive promotion must be hidden');
    assert.ok(!html.includes('Hidden Banner'), 'Inactive banner must be hidden');
    assert.ok(!html.includes('Expired Banner'), 'Expired banner must be hidden');
    assert.ok(!html.includes('href="javascript:'), 'Unsafe destination must never render as an href');
    assert.ok(!html.includes('Click me'), 'Unsafe destination must not render an invalid CTA link');
  });
});

describe('cart and checkout promo discount display', () => {
  const cartState = {
    lines: [
      {
        product: { id: 'prd-rice', name: 'Long Grain Rice', priceGhs: 78, unit: '5 kg', slug: 'long-grain-rice' },
        quantity: 1,
        lineTotalGhs: 78
      }
    ],
    rawItems: [{ productId: 'prd-rice', quantity: 1 }],
    isCatalogLoading: false,
    deliveryFeeGhs: 12,
    deliveryArea: 'Adum',
    setDeliveryArea: () => {},
    subtotalGhs: 78,
    totalGhs: 90,
    missingProductIds: [],
    appliedPromo: {
      code: 'WELCOME10', discountType: 'percentage', value: 10, discountAmountGhs: 7.8
    },
    setAppliedPromo: () => {},
    setQuantity: () => {},
    removeItem: () => {},
    clearCart: () => {},
    getQuantity: () => 1
  };

  beforeEach(() => {
    globalThis.__FASTY_CART__ = cartState;
  });

  it('shows the discount row and recalculated total on the cart page', () => {
    const html = renderFixture('cart');
    assert.ok(html.includes('Promo discount (WELCOME10)'));
    assert.ok(html.includes('-GHS 7.80'));
    assert.ok(html.includes('GHS 82.20'));
    assert.ok(html.includes('Remove'));
  });

  it('shows the discount row and recalculated total on the checkout page', () => {
    const html = renderFixture('checkout');
    assert.ok(html.includes('Promo discount (WELCOME10)'));
    assert.ok(html.includes('-GHS 7.80'));
    assert.ok(html.includes('GHS 82.20'));
  });

  it('keeps plain checkout totals when no promo is applied', () => {
    globalThis.__FASTY_CART__ = { ...cartState, appliedPromo: null };
    const html = renderFixture('checkout');
    assert.ok(!html.includes('Promo discount'));
    assert.ok(html.includes('GHS 90.00'));
    assert.ok(html.includes('Enter promo code'));
  });
});
