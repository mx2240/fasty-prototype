import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

// This test file opts the application into MongoDB using only the dedicated
// integration URI. The helper validates that URI and its database name.
process.env.NODE_ENV = 'test';
process.env.DB_MODE = 'mongodb';

let context;
let server;
let baseUrl;
let User;
let createApp;
let createMongoIntegrationContext;
const createdEmails = new Set();

const request = async (path, { method = 'GET', body } = {}) => {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${baseUrl}/api/v1${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  return { status: response.status, payload: await response.json() };
};

function uniqueEmail(label) {
  const email = `mongo-${label}-${Date.now()}-${Math.random().toString(36).slice(2)}@example.test`;
  createdEmails.add(email);
  return email;
}

before(async () => {
  ({ createMongoIntegrationContext } = await import('./helper.js'));
  context = await createMongoIntegrationContext();
  ({ User } = context.models);
  ({ createApp } = await import('../../src/app.js'));
  server = createApp().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (context) {
    await User.deleteMany({ email: { $in: [...createdEmails] } });
    await context.close();
  }
});

describe('MongoDB customer registration', () => {
  it('registers a customer, persists a salted hash, and never exposes it', async () => {
    const email = uniqueEmail('success');
    const password = 'correct horse battery staple';
    const response = await request('/auth/register', {
      method: 'POST',
      body: { name: 'Mongo Customer', email, password }
    });

    assert.equal(response.status, 201);
    assert.ok(response.payload.data.token);
    assert.equal(response.payload.data.user.passwordHash, undefined);
    assert.equal(JSON.stringify(response.payload).includes('passwordHash'), false);

    const persisted = await User.findOne({ email }).select('+passwordHash').lean();
    assert.ok(persisted);
    assert.equal(persisted.email, email);
    assert.equal(persisted.role, 'customer');
    assert.match(persisted.passwordHash, /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    assert.notEqual(persisted.passwordHash, password);
  });

  it('rejects duplicate email registration case-insensitively without a second record', async () => {
    const email = uniqueEmail('duplicate');
    const first = await request('/auth/register', {
      method: 'POST',
      body: { name: 'First Customer', email: email.toUpperCase(), password: 'correct horse battery staple' }
    });
    assert.equal(first.status, 201);

    const duplicate = await request('/auth/register', {
      method: 'POST',
      body: { name: 'Second Customer', email: email, password: 'another correct password' }
    });
    assert.equal(duplicate.status, 409);
    assert.equal(await User.countDocuments({ email }), 1);
  });

  it('rejects invalid input and does not create a database record', async () => {
    const email = uniqueEmail('invalid');
    const response = await request('/auth/register', {
      method: 'POST',
      body: { name: 'A', email, password: 'short' }
    });

    assert.equal(response.status, 400);
    assert.equal(await User.countDocuments({ email }), 0);
  });
});
