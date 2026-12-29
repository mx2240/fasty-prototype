import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { describe, it } from 'node:test';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const serverRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const probe = `
  import('./src/config/env.js')
    .then(({ env }) => process.stdout.write(JSON.stringify({ nodeEnv: env.nodeEnv, dbMode: env.dbMode })))
    .catch((error) => {
      process.stderr.write(error.message);
      process.exit(1);
    });
`;

function loadEnv(overrides = {}) {
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', probe], {
    cwd: serverRoot,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      DB_MODE: '',
      MONGODB_URI: '',
      MONGODB_TEST_URI: '',
      ...overrides
    },
    encoding: 'utf8'
  });
  return result;
}

describe('production database configuration', () => {
  it('keeps memory mode for tests and local development', () => {
    const result = loadEnv({ NODE_ENV: 'test' });
    assert.equal(result.status, 0);
    assert.deepEqual(JSON.parse(result.stdout), { nodeEnv: 'test', dbMode: 'memory' });

    const development = loadEnv({ NODE_ENV: 'development', DB_MODE: 'memory' });
    assert.equal(development.status, 0);
    assert.deepEqual(JSON.parse(development.stdout), { nodeEnv: 'development', dbMode: 'memory' });
  });

  it('rejects missing, memory and incorrect database modes in production', () => {
    for (const dbMode of ['', 'memory', 'mongo']) {
      const result = loadEnv({ NODE_ENV: 'production', DB_MODE: dbMode });
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /DB_MODE=mongodb is required when NODE_ENV=production/);
    }
  });

  it('rejects a missing or malformed MongoDB URI in production', () => {
    const missing = loadEnv({ NODE_ENV: 'production', DB_MODE: 'mongodb' });
    assert.notEqual(missing.status, 0);
    assert.match(missing.stderr, /MONGODB_URI is required/);

    const malformed = loadEnv({
      NODE_ENV: 'production',
      DB_MODE: 'mongodb',
      MONGODB_URI: 'not-a-mongodb-uri'
    });
    assert.notEqual(malformed.status, 0);
    assert.match(malformed.stderr, /MONGODB_URI must be a valid/);
  });

  it('accepts a valid staging database URI without exposing it', () => {
    const result = loadEnv({
      NODE_ENV: 'production',
      DB_MODE: 'mongodb',
      MONGODB_URI: 'mongodb://staging.example.invalid:27017/fasty_staging'
    });
    assert.equal(result.status, 0);
    assert.deepEqual(JSON.parse(result.stdout), { nodeEnv: 'production', dbMode: 'mongodb' });
    assert.doesNotMatch(result.stdout, /staging\.example\.invalid|fasty_staging/);
  });

  it('accepts a valid standard multi-host MongoDB test URI', () => {
    const result = loadEnv({
      NODE_ENV: 'test',
      DB_MODE: 'mongodb',
      MONGODB_TEST_URI: 'mongodb://integration-user:secret@host1:27017,host2:27017/fasty-integration-test'
    });
    assert.equal(result.status, 0);
    assert.deepEqual(JSON.parse(result.stdout), { nodeEnv: 'test', dbMode: 'mongodb' });
  });
});
