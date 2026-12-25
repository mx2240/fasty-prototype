import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { createDemoAuthController } from '../src/theme/demoAuthController.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function createMemoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key)
  };
}

function createApiError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function createHarness({ token = '', promptResults = ['test-access-key'] } = {}) {
  const calls = {
    prompts: 0,
    demoConfig: 0,
    demoUsers: [],
    demoLogin: [],
    me: [],
    logout: []
  };
  const storage = createMemoryStorage(token ? { 'fasty.demoToken': token } : {});
  const users = [
    { id: 'usr-customer', email: 'customer.demo@fasty.example', role: 'customer' },
    { id: 'usr-admin', email: 'admin.demo@fasty.example', role: 'admin' },
    { id: 'usr-warehouse', email: 'warehouse.demo@fasty.example', role: 'warehouse' },
    { id: 'usr-rider', email: 'rider.demo@fasty.example', role: 'rider' }
  ];

  const endpoints = {
    getDemoConfig: async () => {
      calls.demoConfig += 1;
      return { data: { enabled: true, requiresAccessKey: true } };
    },
    getDemoUsers: async (accessKey) => {
      calls.demoUsers.push(accessKey);
      return { data: users };
    },
    demoLogin: async (email, accessKey) => {
      calls.demoLogin.push({ email, accessKey });
      const user = users.find((item) => item.email === email);
      return { data: { demoToken: `token-for-${email}`, user } };
    },
    getMe: async (demoToken) => {
      calls.me.push(demoToken);
      return { data: users[0], token: demoToken };
    },
    demoLogout: async (demoToken) => {
      calls.logout.push(demoToken);
      return { message: 'Demo session ended' };
    }
  };

  const prompt = () => {
    calls.prompts += 1;
    return promptResults[Math.min(calls.prompts - 1, promptResults.length - 1)];
  };

  const controller = createDemoAuthController({
    endpoints,
    prompt,
    storage
  });

  return { controller, endpoints, calls, storage, users };
}

describe('demo authentication session lifecycle', () => {
  it('bootstraps once and does not prompt again across navigation or duplicate bootstrap calls', async () => {
    const { controller, calls } = createHarness();

    await Promise.all([controller.bootstrap(), controller.bootstrap(), controller.bootstrap()]);
    await controller.bootstrap();
    // Simulated SPA navigation only reads the existing React session state.
    assert.equal(controller.getSnapshot().demoAccessKey, 'test-access-key');

    assert.equal(calls.prompts, 1);
    assert.equal(calls.demoConfig, 1);
    assert.equal(calls.demoUsers.length, 1);
    assert.equal(calls.demoUsers[0], 'test-access-key');
    assert.equal(controller.getSnapshot().demoUsers.length, 4);
    assert.equal(controller.getSnapshot().isLoading, false);
  });

  it('keeps the key across customer, admin, warehouse and rider profile switches', async () => {
    const { controller, calls, storage } = createHarness();
    await controller.bootstrap();

    for (const email of [
      'customer.demo@fasty.example',
      'warehouse.demo@fasty.example',
      'admin.demo@fasty.example',
      'rider.demo@fasty.example'
    ]) {
      await controller.loginAs(email);
      assert.equal(controller.getSnapshot().demoUser.email, email);
    }

    assert.equal(calls.prompts, 1);
    assert.deepEqual(
      calls.demoLogin.map((call) => call.accessKey),
      ['test-access-key', 'test-access-key', 'test-access-key', 'test-access-key']
    );
    assert.equal(storage.data.size, 1);
    assert.equal(storage.getItem('fasty.demoToken'), 'token-for-rider.demo@fasty.example');
    assert.ok(![...storage.data.values()].includes('test-access-key'));
  });

  it('keeps the key and demo session on temporary refresh failures, clearing only an invalid session', async () => {
    const { controller, endpoints, calls } = createHarness({ token: 'existing-token' });
    await controller.bootstrap();
    assert.equal(calls.prompts, 1);
    assert.equal(calls.me.length, 1);
    assert.equal(controller.getSnapshot().demoUser.email, 'customer.demo@fasty.example');

    endpoints.getMe = async () => {
      throw createApiError(0, 'Cannot reach the FASTY API. Is the backend running?');
    };
    await controller.refreshSession('existing-token');
    assert.equal(controller.getSnapshot().demoAccessKey, 'test-access-key');
    assert.equal(controller.getSnapshot().demoToken, 'existing-token');
    assert.equal(controller.getSnapshot().demoUser.email, 'customer.demo@fasty.example');
    assert.equal(calls.prompts, 1);

    endpoints.getMe = async () => {
      throw createApiError(503, 'Service unavailable');
    };
    await controller.refreshSession('existing-token');
    assert.equal(controller.getSnapshot().demoAccessKey, 'test-access-key');
    assert.equal(controller.getSnapshot().demoToken, 'existing-token');
    assert.equal(calls.prompts, 1);

    endpoints.getMe = async () => {
      throw createApiError(401, 'Your demo session is invalid or expired');
    };
    await controller.refreshSession('existing-token');
    assert.equal(controller.getSnapshot().demoAccessKey, 'test-access-key');
    assert.equal(controller.getSnapshot().demoToken, '');
    assert.equal(controller.getSnapshot().demoUser, null);
    assert.equal(calls.prompts, 1);
  });

  it('keeps the prompted key when profile loading fails transiently and reuses it on retry', async () => {
    const { controller, endpoints, calls } = createHarness();
    endpoints.getDemoUsers = async (accessKey) => {
      calls.demoUsers.push(accessKey);
      throw createApiError(0, 'Cannot reach the FASTY API. Is the backend running?');
    };

    await controller.bootstrap();

    assert.equal(calls.prompts, 1);
    assert.equal(calls.demoUsers.length, 1);
    assert.equal(controller.getSnapshot().demoAccessKey, 'test-access-key');
    assert.match(controller.getSnapshot().error, /Cannot reach the FASTY API/);

    endpoints.getDemoUsers = async (accessKey) => {
      calls.demoUsers.push(accessKey);
      return { data: [] };
    };
    await controller.loginAs('customer.demo@fasty.example');
    assert.equal(calls.prompts, 1);
    assert.equal(calls.demoLogin[0].accessKey, 'test-access-key');
    assert.equal(controller.getSnapshot().demoToken, 'token-for-customer.demo@fasty.example');
  });

  it('keeps the key when demo login fails temporarily, but clears it when the key is rejected', async () => {
    const { controller, endpoints, calls } = createHarness({
      promptResults: ['first-key', 'second-key']
    });
    await controller.bootstrap();
    assert.equal(calls.prompts, 1);

    endpoints.demoLogin = async (email, accessKey) => {
      calls.demoLogin.push({ email, accessKey });
      throw createApiError(0, 'Cannot reach the FASTY API. Is the backend running?');
    };
    await assert.rejects(controller.loginAs('admin.demo@fasty.example'), /Cannot reach/);
    assert.equal(controller.getSnapshot().demoAccessKey, 'first-key');

    endpoints.demoLogin = async (email, accessKey) => {
      calls.demoLogin.push({ email, accessKey });
      throw createApiError(401, 'A valid demonstration access key is required');
    };
    await assert.rejects(controller.loginAs('admin.demo@fasty.example'), /access key/);
    assert.equal(controller.getSnapshot().demoAccessKey, '');
    assert.equal(calls.prompts, 1);

    endpoints.demoLogin = async (email, accessKey) => {
      calls.demoLogin.push({ email, accessKey });
      return {
        data: {
          demoToken: 'new-admin-token',
          user: { id: 'usr-admin', email, role: 'admin' }
        }
      };
    };
    await controller.loginAs('admin.demo@fasty.example');
    assert.equal(calls.prompts, 2);
    assert.equal(calls.demoLogin.at(-1).accessKey, 'second-key');
    assert.equal(controller.getSnapshot().demoAccessKey, 'second-key');
  });

  it('clears the key and demo session on explicit logout and prompts for the next demo session', async () => {
    const { controller, endpoints, calls, storage } = createHarness({
      promptResults: ['first-key', 'second-key']
    });
    await controller.bootstrap();
    await controller.loginAs('admin.demo@fasty.example');
    assert.equal(calls.prompts, 1);
    assert.equal(controller.getSnapshot().demoAccessKey, 'first-key');

    endpoints.demoLogout = async () => {
      throw createApiError(0, 'Cannot reach the FASTY API. Is the backend running?');
    };
    await controller.logout();

    assert.equal(controller.getSnapshot().demoAccessKey, '');
    assert.equal(controller.getSnapshot().demoToken, '');
    assert.equal(controller.getSnapshot().demoUser, null);
    assert.equal(storage.getItem('fasty.demoToken'), null);

    endpoints.demoLogout = async (token) => {
      calls.logout.push(token);
      return { message: 'Demo session ended' };
    };
    await controller.bootstrap();
    assert.equal(calls.demoConfig, 1);
    assert.equal(calls.prompts, 1);

    await controller.loginAs('warehouse.demo@fasty.example');
    assert.equal(calls.prompts, 2);
    assert.equal(calls.demoLogin.at(-1).accessKey, 'second-key');
  });

  it('never persists the access key in browser storage or frontend environment variables', () => {
    for (const relativePath of [
      'src/theme/ThemeProvider.jsx',
      'src/theme/demoAuthController.js'
    ]) {
      const source = readFileSync(join(root, relativePath), 'utf8');
      assert.doesNotMatch(source, /localStorage/);
      assert.doesNotMatch(source, /document\.cookie/);
      assert.doesNotMatch(source, /VITE_[A-Z_]*ACCESS/i);
      assert.doesNotMatch(source, /(?:localStorage|sessionStorage|cookie)s?\.(?:setItem|set)\([^)]*access/i);
      assert.doesNotMatch(source, /storage\.setItem\([^)]*access/i);
    }
  });
});
