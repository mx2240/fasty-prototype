import 'dotenv/config';
import mongoose from 'mongoose';

const requestedDbMode = (process.env.DB_MODE || '').trim().toLowerCase();
const nodeEnv = process.env.NODE_ENV || 'development';
// MongoDB integration tests use a separately validated URI and must never
// borrow the application's MONGODB_URI.
const mongodbUri = (nodeEnv === 'test'
  ? process.env.MONGODB_TEST_URI
  : process.env.MONGODB_URI || '')?.trim() || '';
const demoAuthEnabled = process.env.DEMO_AUTH_ENABLED === 'true'
  || (process.env.DEMO_AUTH_ENABLED !== 'false' && nodeEnv !== 'production');
const demoAccessKey = (process.env.DEMO_ACCESS_KEY || '').trim();
const approvedTestDatabaseNames = new Set(['fasty_integration_test', 'fasty-integration-test']);

function validateMongoUri(uri, { requireTestDatabase }) {
  if (!/^mongodb(?:\+srv)?:\/\//.test(uri)) {
    throw new Error('URI must use mongodb:// or mongodb+srv://.');
  }

  let client;
  try {
    client = new mongoose.mongo.MongoClient(uri);
  } catch {
    throw new Error('URI must be a valid MongoDB connection string.');
  }

  const authorityMatch = uri.match(/^mongodb(?:\+srv)?:\/\/([^/?#]*)/);
  if (!authorityMatch?.[1]) {
    throw new Error('URI must include a MongoDB host.');
  }
  if (requireTestDatabase && !client.options.credentials) {
    throw new Error('MONGODB_TEST_URI must include MongoDB credentials.');
  }

  const pathMatch = uri.match(/^mongodb(?:\+srv)?:\/\/[^/?#]*(?:\/([^?#]*))?(?:[?#]|$)/);
  const encodedDatabaseName = pathMatch?.[1];
  if (requireTestDatabase && !encodedDatabaseName) {
    throw new Error('MONGODB_TEST_URI must include a database name.');
  }

  if (requireTestDatabase) {
    let databaseName;
    try {
      databaseName = decodeURIComponent(encodedDatabaseName);
    } catch {
      throw new Error('MONGODB_TEST_URI contains an invalid database path.');
    }
    if (!approvedTestDatabaseNames.has(databaseName)) {
      throw new Error(
        'MONGODB_TEST_URI must target only fasty_integration_test or fasty-integration-test.'
      );
    }
  }

  client.close().catch(() => {});
}

if (nodeEnv === 'production' && requestedDbMode !== 'mongodb') {
  throw new Error('DB_MODE=mongodb is required when NODE_ENV=production. Memory mode is only allowed for local development and tests.');
}

const dbMode = requestedDbMode === 'mongodb' ? 'mongodb' : 'memory';

if (dbMode === 'mongodb' && !mongodbUri) {
  throw new Error(
    `${nodeEnv === 'test' ? 'MONGODB_TEST_URI' : 'MONGODB_URI'} is required when DB_MODE=mongodb.`
  );
}
if (dbMode === 'mongodb') {
  try {
    validateMongoUri(mongodbUri, { requireTestDatabase: nodeEnv === 'test' });
  } catch (error) {
    if (error.message.startsWith('MONGODB_TEST_URI')) throw error;
    throw new Error(
      `${nodeEnv === 'test' ? 'MONGODB_TEST_URI' : 'MONGODB_URI'} must be a valid mongodb:// or mongodb+srv:// URI.`
    );
  }
}
if (nodeEnv === 'production' && demoAuthEnabled && !demoAccessKey) {
  throw new Error('DEMO_ACCESS_KEY is required when demo authentication is enabled in production.');
}

export const env = Object.freeze({
  nodeEnv,
  port: Number(process.env.PORT) || 4000,
  host: process.env.HOST || '0.0.0.0',
  dbMode,
  mongodbUri,
  demoAuthEnabled,
  demoAccessKey,
  sessionTtlMs: Number(process.env.SESSION_TTL_MS) || 8 * 60 * 60 * 1000,
  apiRateLimitWindowMs: Number(process.env.API_RATE_LIMIT_WINDOW_MS) || 60 * 1000,
  apiRateLimitMax: Number(process.env.API_RATE_LIMIT_MAX) || 600,
  authRateLimitMax: Number(process.env.AUTH_RATE_LIMIT_MAX) || 100,
  clientOrigins: (process.env.CLIENT_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  apiPrefix: '/api/v1'
});
