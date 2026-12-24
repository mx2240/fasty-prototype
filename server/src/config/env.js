import 'dotenv/config';

const dbMode = process.env.DB_MODE === 'mongodb' ? 'mongodb' : 'memory';
const mongodbUri = (process.env.MONGODB_URI || '').trim();

if (dbMode === 'mongodb' && !mongodbUri) {
  throw new Error('MONGODB_URI is required when DB_MODE=mongodb. See server/.env.example.');
}

export const env = Object.freeze({
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 4000,
  host: process.env.HOST || '0.0.0.0',
  dbMode,
  mongodbUri,
  clientOrigins: (process.env.CLIENT_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  apiPrefix: '/api/v1'
});
