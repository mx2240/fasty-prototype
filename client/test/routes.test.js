import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { after, before, describe, it } from 'node:test';

const require = createRequire(import.meta.url);
const esbuild = require('esbuild');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'node_modules', '.cache', 'fasty-ssr');
const bundlePath = join(outDir, 'harness.mjs');

const ROUTES = [
  '/',
  '/demo',
  '/shop',
  '/shop?category=Fresh+Produce&search=tomato',
  '/products/ripe-plantain',
  '/cart',
  '/checkout',
  '/orders/FST-20261224-A1B2C3/confirmation',
  '/orders/FST-20261224-A1B2C3',
  '/track',
  '/account',
  '/admin',
  '/admin/products',
  '/admin/products/new',
  '/admin/inventory',
  '/admin/orders',
  '/admin/orders/FST-20261224-A1B2C3',
  '/admin/promotions',
  '/admin/promotions/new',
  '/admin/banners',
  '/admin/banners/new',
  '/admin/users',
  '/admin/users/usr-admin',
  '/admin/settings',
  '/admin/hero',
  '/admin/deliveries',
  '/warehouse',
  '/warehouse/incoming',
  '/warehouse/inventory',
  '/rider',
  '/rider/deliveries',
  '/rider/activity',
  '/does-not-exist'
];

function createMemoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key)
  };
}

let renderApp;
const originalConsoleError = console.error;

before(async () => {
  // React Router's useLayoutEffect warning is expected in SSR smoke tests only.
  console.error = (...args) => {
    if (typeof args[0] === 'string' && args[0].includes('useLayoutEffect does nothing on the server')) return;
    originalConsoleError(...args);
  };

  // Bundle JSX for Node SSR smoke tests using the existing Vite/esbuild dependency.
  mkdirSync(outDir, { recursive: true });
  await esbuild.build({
    entryPoints: [join(root, 'test', 'harness.jsx')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    jsx: 'automatic',
    outfile: bundlePath,
    external: ['react', 'react-dom', 'react-dom/server', 'react-router-dom', 'lucide-react'],
    define: { 'import.meta.env.VITE_API_BASE_URL': '"/api/v1"' }
  });

  globalThis.window = {
    localStorage: createMemoryStorage(),
    scrollTo: () => {}
  };
  globalThis.sessionStorage = createMemoryStorage();
  globalThis.fetch = async () => {
    throw new Error('SSR smoke test should not perform network requests');
  };

  ({ renderApp } = await import(pathToFileURL(bundlePath).href));
});

after(() => {
  console.error = originalConsoleError;
});

describe('storefront route rendering', () => {
  it('renders every storefront route without runtime errors', () => {
    for (const route of ROUTES) {
      const html = renderApp(route);
      assert.ok(html.includes('FASTY'), `FASTY brand missing on ${route}`);
      assert.ok(
        html.includes('Prototype') || html.includes('prototype'),
        `Prototype notice missing on ${route}`
      );
    }
  });

  it('renders the public landing page with the demo CTA', () => {
    const html = renderApp('/');
    assert.ok(html.includes('Groceries that move at'));
    assert.ok(html.includes('Explore the demo'));
    assert.ok(html.includes('How FASTY works'));
  });

  it('renders the customer demonstration storefront separately', () => {
    const html = renderApp('/demo');
    assert.ok(html.includes('Fresh groceries'));
    assert.ok(html.includes('Adum, Kumasi'));
    assert.ok(html.includes('Basket'));
    assert.ok(html.includes('Theme Studio'));
    assert.ok(html.includes('Demo profile'));
  });

  it('restores a persisted cart count in the header on initial render', () => {
    globalThis.window.localStorage = createMemoryStorage({
      'fasty.cart.v1': JSON.stringify([
        { productId: 'prd-plantain', quantity: 2 },
        { productId: 'prd-tomatoes', quantity: 1 }
      ])
    });
    const html = renderApp('/demo');
    assert.ok(html.includes('Shopping basket, 3 items'), 'Header basket badge should show 3 items');
    globalThis.window.localStorage = createMemoryStorage();
  });
});
