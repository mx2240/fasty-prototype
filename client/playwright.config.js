import { defineConfig } from '@playwright/test';

const approvedTestDatabases = new Set(['fasty_integration_test', 'fasty-integration-test']);
const testMongoUri = process.env.MONGODB_TEST_URI?.trim() || '';

function validateTestDatabaseUri(uri) {
  const match = uri.match(/^mongodb(?:\+srv)?:\/\/([^/?#]+)\/([^?#]*)(?:[?#]|$)/);
  if (!match) {
    throw new Error('Browser tests are blocked: set MONGODB_TEST_URI to the dedicated integration database.');
  }

  const authority = match[1];
  const at = authority.lastIndexOf('@');
  const credentials = at >= 0 ? authority.slice(0, at) : '';
  const host = at >= 0 ? authority.slice(at + 1) : authority;
  const databaseName = decodeURIComponent(match[2]);
  if (!credentials.includes(':') || !host || !approvedTestDatabases.has(databaseName)) {
    throw new Error('Browser tests are blocked: MONGODB_TEST_URI must use credentials and an approved integration database.');
  }
}

if (!testMongoUri) {
  throw new Error('Browser tests are blocked: MONGODB_TEST_URI is required; MONGODB_URI is never used.');
}
validateTestDatabaseUri(testMongoUri);

// The API server and integration fixtures independently enforce this mode and
// the approved database allowlist. Never inherit application database mode.
process.env.NODE_ENV = 'test';
process.env.DB_MODE = 'mongodb';

const apiEnvironment = {
  ...process.env,
  NODE_ENV: 'test',
  DB_MODE: 'mongodb',
  MONGODB_TEST_URI: testMongoUri,
  DEMO_AUTH_ENABLED: 'true',
  DEMO_ACCESS_KEY: 'fasty-playwright-integration-only',
  HOST: '127.0.0.1',
  PORT: '4000'
};

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.js',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: 'list',
  outputDir: './test-results',
  use: {
    baseURL: 'http://127.0.0.1:5173',
    browserName: 'chromium',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    viewport: { width: 1365, height: 900 }
  },
  webServer: [
    {
      command: 'npm --prefix ../server run start',
      url: 'http://127.0.0.1:4000/api/v1/health',
      reuseExistingServer: false,
      timeout: 60_000,
      env: apiEnvironment
    },
    {
      command: 'npm run dev -- --host 127.0.0.1 --port 5173 --strictPort',
      url: 'http://127.0.0.1:5173',
      reuseExistingServer: false,
      timeout: 60_000,
      env: { ...process.env, VITE_API_PROXY_TARGET: 'http://127.0.0.1:4000' }
    }
  ]
});
