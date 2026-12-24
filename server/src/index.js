import { createApp } from './app.js';
import { env } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { seedDatabaseIfMongo } from './config/seed.js';

async function start() {
  await connectDatabase();
  await seedDatabaseIfMongo();

  const app = createApp();
  const server = app.listen(env.port, env.host, () => {
    console.log(`[server] FASTY API listening on http://127.0.0.1:${env.port}${env.apiPrefix}`);
    console.log(`[server] Database mode: ${env.dbMode}`);
  });

  const shutdown = async (signal) => {
    console.log(`[server] Received ${signal}, shutting down...`);
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start().catch((error) => {
  console.error('[server] Failed to start:', error);
  process.exit(1);
});
