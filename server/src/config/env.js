import 'dotenv/config';

const dbMode = process.env.DB_MODE === 'mongodb' ? 'mongodb' : 'memory';
const mongodbUri = (process.env.MONGODB_URI || '').trim();
const nodeEnv = process.env.NODE_ENV || 'development';
const demoAuthEnabled = process.env.DEMO_AUTH_ENABLED === 'true'
  || (process.env.DEMO_AUTH_ENABLED !== 'false' && nodeEnv !== 'production');
const demoAccessKey = (process.env.DEMO_ACCESS_KEY || '').trim();

if (dbMode === 'mongodb' && !mongodbUri) {
  throw new Error('MONGODB_URI is required when DB_MODE=mongodb. See server/.env.example.');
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
