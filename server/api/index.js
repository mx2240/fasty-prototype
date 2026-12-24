import { createApp } from '../src/app.js';
import { connectDatabase } from '../src/config/db.js';
import { seedDatabaseIfMongo } from '../src/config/seed.js';

let appPromise;

async function initializeApp() {
  if (!appPromise) {
    appPromise = (async () => {
      await connectDatabase();
      await seedDatabaseIfMongo();
      return createApp();
    })().catch((error) => {
      appPromise = undefined;
      throw error;
    });
  }
  return appPromise;
}

export default async function handler(req, res) {
  const app = await initializeApp();
  return app(req, res);
}
