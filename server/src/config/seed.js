import { env } from './env.js';
import { SAMPLE_PRODUCTS, SAMPLE_USERS, INITIAL_THEME } from '../data/sampleData.js';
import { Product } from '../models/Product.js';
import { User } from '../models/User.js';
import { ThemeSetting } from '../models/ThemeSetting.js';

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
  console.log('[db] Sample catalogue and users verified in MongoDB');
}
