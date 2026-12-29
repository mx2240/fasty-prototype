/**
 * One-off maintenance script for databases created before Promotion.usageCount
 * existed. It is intentionally not imported by the server or the test suites
 * and must be run manually with DB_MODE=mongodb configured.
 */
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { Promotion } from '../src/models/Promotion.js';
import { Order } from '../src/models/Order.js';

async function run() {
  if (env.dbMode !== 'mongodb') {
    throw new Error('Set DB_MODE=mongodb and MONGODB_URI before running this backfill.');
  }
  await mongoose.connect(env.mongodbUri);
  try {
    const promotions = await Promotion.find().lean();
    for (const promotion of promotions) {
      const filters = [];
      if (promotion.code) filters.push({ 'promotion.code': promotion.code });
      filters.push({ 'promotion.promotionId': String(promotion._id) });
      const usageCount = await Order.countDocuments({
        status: { $ne: 'cancelled' },
        $or: filters
      });
      await Promotion.updateOne({ _id: promotion._id }, { $set: { usageCount } });
    }
    console.log(`[backfill] Updated usageCount for ${promotions.length} promotions`);
  } finally {
    await mongoose.disconnect();
  }
}

run().catch((error) => {
  console.error('[backfill] Failed:', error.message);
  process.exitCode = 1;
});
