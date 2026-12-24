import mongoose from 'mongoose';
import { env } from './env.js';

/**
 * Connects to MongoDB when DB_MODE=mongodb. In memory mode no connection is
 * needed: repositories use the seeded in-memory store instead.
 */
export async function connectDatabase() {
  if (env.dbMode === 'memory') {
    console.log('[db] Using in-memory sample data (DB_MODE=memory)');
    return { mode: 'memory' };
  }

  mongoose.set('strictQuery', true);
  await mongoose.connect(env.mongodbUri, { serverSelectionTimeoutMS: 5000 });
  console.log(`[db] Connected to MongoDB (${env.dbMode})`);
  return { mode: 'mongodb' };
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
