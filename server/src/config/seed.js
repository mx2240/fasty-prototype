import { env } from './env.js';
import {
  SAMPLE_PRODUCTS,
  SAMPLE_USERS,
  INITIAL_THEME,
  SAMPLE_PROMOTIONS,
  SAMPLE_BANNERS,
  SAMPLE_STORE_SETTINGS
} from '../data/sampleData.js';
import { Product } from '../models/Product.js';
import { User } from '../models/User.js';
import { ThemeSetting } from '../models/ThemeSetting.js';
import { Promotion } from '../models/Promotion.js';
import { Banner } from '../models/Banner.js';
import { StoreSetting } from '../models/StoreSetting.js';

/** Seeds sample data when running with a real MongoDB database. */
export async function seedDatabaseIfMongo() {
  if (env.dbMode !== 'mongodb') return;

  for (const item of SAMPLE_PRODUCTS) {
    const { id, ...fields } = item;
    await Product.updateOne({ slug: item.slug }, { $setOnInsert: fields }, { upsert: true });
  }

  for (const item of SAMPLE_USERS) {
    const { id, ...fields } = item;
    await User.updateOne({ email: item.email }, { $setOnInsert: fields }, { upsert: true });
  }

  await ThemeSetting.updateOne({ key: INITIAL_THEME.key }, { $setOnInsert: INITIAL_THEME }, { upsert: true });

  for (const item of SAMPLE_PROMOTIONS) {
    const { id, ...fields } = item;
    await Promotion.updateOne({ code: item.code }, { $setOnInsert: fields }, { upsert: true });
  }

  for (const item of SAMPLE_BANNERS) {
    const { id, ...fields } = item;
    await Banner.updateOne({ title: item.title }, { $setOnInsert: fields }, { upsert: true });
  }

  for (const item of SAMPLE_STORE_SETTINGS) {
    const { id, ...fields } = item;
    await StoreSetting.updateOne({ key: item.key }, { $setOnInsert: fields }, { upsert: true });
  }

  console.log('[db] Sample catalogue, users, promotions, banners and store settings verified in MongoDB');
}
