/**
 * Safely backfills Promotion.usageCount for databases created before the field
 * existed. Defaults to a read-only dry run; writes require explicit apply and
 * exact database confirmation. See docs/promotion-usage-backfill.md.
 */
import mongoose from 'mongoose';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../src/config/env.js';
import { Promotion } from '../src/models/Promotion.js';
import { Order } from '../src/models/Order.js';
import { runPromotionUsageBackfill } from './promotionUsageBackfill.js';

async function main() {
  await runPromotionUsageBackfill({
    argv: process.argv.slice(2),
    dbMode: env.dbMode,
    mongodbUri: env.mongodbUri,
    connect: (uri) => mongoose.connect(uri),
    disconnect: () => mongoose.disconnect(),
    getDatabaseName: () => mongoose.connection.db?.databaseName,
    startSession: () => mongoose.startSession(),
    Promotion,
    Order
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(() => {
    // Driver errors can contain connection details, so never print their text.
    console.error('[backfill] Failed; error details suppressed to protect connection information.');
    process.exitCode = 1;
  });
}
