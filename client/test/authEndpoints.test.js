import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { after, before, describe, it } from 'node:test';

const require = createRequire(import.meta.url);
const esbuild = require('esbuild');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'node_modules', '.cache', 'fasty-auth');
const bundlePath = join(outDir, 'endpoints.mjs');
const themeBundlePath = join(outDir, 'theme-provider.mjs');

let endpoints;
let themeProvider;
let originalFetch;

before(async () => {
  mkdirSync(outDir, { recursive: true });
  await esbuild.build({
    entryPoints: [join(root, 'src', 'api', 'endpoints.js')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: bundlePath,
    define: { 'import.meta.env.VITE_API_BASE_URL': '"/api/v1"' }
  });
  await esbuild.build({
    entryPoints: [join(root, 'src', 'theme', 'ThemeProvider.jsx')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: themeBundlePath,
    external: ['react'],
    define: { 'import.meta.env.VITE_API_BASE_URL': '"/api/v1"' }
  });
  endpoints = await import(pathToFileURL(bundlePath).href);
  themeProvider = await import(pathToFileURL(themeBundlePath).href);
  originalFetch = globalThis.fetch;
});

after(() => {
  globalThis.fetch = originalFetch;
});

function mockResponse(status = 200, payload = { success: true, data: [] }) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload
  };
}

describe('controlled demo authentication requests', () => {
  it('bypasses browser conditional caching and unwraps a normal catalogue response', async () => {
    let request;
    const products = [{ id: 'prd-plantain', name: 'Ripe Plantain' }];
    globalThis.fetch = async (url, options) => {
      request = { url, options };
      return mockResponse(200, { success: true, data: products });
    };

    const result = await endpoints.getProducts();

    assert.deepEqual(result.data, products);
    assert.equal(request.url, '/api/v1/catalog');
    assert.equal(request.options.cache, 'no-store');
  });

  it('sends the access key when loading demo users', async () => {
    let request;
    globalThis.fetch = async (url, options) => {
      request = { url, options };
      return mockResponse(200, { success: true, data: [{ id: 'usr-admin' }] });
    };

    const result = await endpoints.getDemoUsers('test-access-key');

    assert.deepEqual(result.data, [{ id: 'usr-admin' }]);
    assert.equal(request.url, '/api/v1/auth/demo-users');
    assert.equal(request.options.headers['x-demo-access-key'], 'test-access-key');
  });

  it('does not invent or persist an access key when none is supplied', async () => {
    let request;
    globalThis.fetch = async (url, options) => {
      request = { url, options };
      return mockResponse(401, {
        success: false,
        error: { message: 'A valid demonstration access key is required' }
      });
    };

    await assert.rejects(
      endpoints.getDemoUsers(),
      (error) => error.status === 401 && /access key is required/.test(error.message)
    );
    assert.equal(request.options.headers['x-demo-access-key'], undefined);
    assert.equal(request.options.body, undefined);
  });

  it('surfaces an incorrect access key response without retrying or storing it', async () => {
    let requestCount = 0;
    globalThis.fetch = async (_url, options) => {
      requestCount += 1;
      assert.equal(options.headers['x-demo-access-key'], 'incorrect-key');
      return mockResponse(401, {
        success: false,
        error: { message: 'A valid demonstration access key is required' }
      });
    };

    await assert.rejects(
      endpoints.getDemoUsers('incorrect-key'),
      (error) => error.status === 401 && /valid demonstration access key/.test(error.message)
    );
    assert.equal(requestCount, 1);
  });

  it('loads profiles with the prompted key before login is available', async () => {
    let suppliedKey;
    const result = await themeProvider.loadDemoUsers({
      enabled: true,
      requiresAccessKey: true,
      prompt: () => 'test-access-key',
      getUsers: async (accessKey) => {
        suppliedKey = accessKey;
        return { data: [{ id: 'usr-customer', role: 'customer' }] };
      }
    });

    assert.equal(suppliedKey, 'test-access-key');
    assert.deepEqual(result.users, [{ id: 'usr-customer', role: 'customer' }]);
    assert.equal(result.accessKey, 'test-access-key');
  });

  it('handles a cancelled access-key prompt without calling demo-users', async () => {
    let requestCount = 0;

    await assert.rejects(
      themeProvider.loadDemoUsers({
        enabled: true,
        requiresAccessKey: true,
        prompt: () => null,
        getUsers: async () => {
          requestCount += 1;
          return { data: [] };
        }
      }),
      /demonstration access key is required/
    );
    assert.equal(requestCount, 0);
  });

  it('continues to send the access key with demo login', async () => {
    let request;
    globalThis.fetch = async (url, options) => {
      request = { url, options };
      return mockResponse(200, {
        success: true,
        data: { demoToken: 'test-token', user: { id: 'usr-admin', role: 'admin' } }
      });
    };

    const result = await endpoints.demoLogin('admin.demo@fasty.example', 'test-access-key');

    assert.equal(result.data.demoToken, 'test-token');
    assert.equal(request.url, '/api/v1/auth/demo-login');
    assert.equal(request.options.headers['x-demo-access-key'], 'test-access-key');
    assert.deepEqual(JSON.parse(request.options.body), { email: 'admin.demo@fasty.example' });
  });

  it('requests product details with the supplied identifier and handles missing products', async () => {
    let request;
    globalThis.fetch = async (url, options) => {
      request = { url, options };
      return mockResponse(404, {
        success: false,
        error: { message: 'Product not found' }
      });
    };

    await assert.rejects(
      endpoints.getProductById('missing-product'),
      (error) => error.status === 404 && error.message === 'Product not found'
    );
    assert.equal(request.url, '/api/v1/catalog/missing-product');
  });

  it('sends the exact admin status-update request contract', async () => {
    let request;
    globalThis.fetch = async (url, options) => {
      request = { url, options };
      return mockResponse(200, {
        success: true,
        data: { orderNumber: 'FST-20261225-A1B2C3', status: 'confirmed' }
      });
    };

    const result = await endpoints.updateOrderStatus(
      'FST-20261225-A1B2C3',
      { status: 'confirmed' },
      'admin-token'
    );

    assert.equal(result.data.status, 'confirmed');
    assert.equal(request.url, '/api/v1/admin/orders/FST-20261225-A1B2C3');
    assert.equal(request.options.method, 'PATCH');
    assert.deepEqual(JSON.parse(request.options.body), { status: 'confirmed' });
    assert.equal(request.options.headers['x-demo-token'], 'admin-token');
  });

  it('returns valid product details for a MongoDB product identifier', async () => {
    let request;
    globalThis.fetch = async (url, options) => {
      request = { url, options };
      return mockResponse(200, {
        success: true,
        data: {
          id: '6b2d92405d49ef34eb4eff6d',
          slug: 'ripe-plantain',
          name: 'Ripe Plantain',
          priceGhs: 18.5,
          stock: 42
        }
      });
    };

    const result = await endpoints.getProductById('6b2d92405d49ef34eb4eff6d');

    assert.equal(result.data.slug, 'ripe-plantain');
    assert.equal(request.url, '/api/v1/catalog/6b2d92405d49ef34eb4eff6d');
  });

  it('keeps the access key out of browser storage in ThemeProvider', () => {
    const source = readFileSync(join(root, 'src', 'theme', 'ThemeProvider.jsx'), 'utf8');

    assert.match(source, /setDemoAccessKey/);
    assert.doesNotMatch(source, /fasty\.demoAccessKey/);
    assert.doesNotMatch(source, /localStorage\.setItem\([^)]*access/i);
    assert.doesNotMatch(source, /sessionStorage\.setItem\([^)]*access/i);
  });
});
