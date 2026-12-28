import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { User } from '../../src/models/User.js';
import { Product } from '../../src/models/Product.js';
import { Order } from '../../src/models/Order.js';
import { Promotion } from '../../src/models/Promotion.js';

const APPROVED_DATABASE_NAMES = new Set(['fasty_integration_test', 'fasty-integration-test']);
const TEST_COLLECTION_NAME = 'integration_test_records';

const integrationRecordSchema = new mongoose.Schema(
  {
    integrationRunId: { type: String, required: true, index: true },
    marker: { type: String, required: true },
    payload: { type: mongoose.Schema.Types.Mixed, default: {} }
  },
  { collection: TEST_COLLECTION_NAME, timestamps: true }
);

const IntegrationTestRecord = mongoose.models.IntegrationTestRecord
  || mongoose.model('IntegrationTestRecord', integrationRecordSchema);

const indexDefinitions = [
  { model: User, label: 'customer email', key: { email: 1 }, unique: true },
  { model: Product, label: 'product barcode', key: { barcode: 1 }, unique: true },
  {
    model: Order,
    label: 'delivery-bag QR reference',
    key: { 'warehouse.bags.qrReference': 1 },
    unique: true,
    name: 'unique_delivery_bag_qr_reference'
  },
  {
    model: Order,
    label: 'delivery-bag ID',
    key: { 'warehouse.bags.bagId': 1 },
    unique: true,
    name: 'unique_delivery_bag_id'
  },
  {
    model: Order,
    label: 'active pickup PIN',
    key: { 'warehouse.pickupPin': 1 },
    unique: true,
    name: 'unique_active_pickup_pin'
  },
  { model: Order, label: 'order number', key: { orderNumber: 1 }, unique: true }
];

function databaseNameFromUri(uri) {
  let parsed;
  try {
    parsed = new URL(uri);
  } catch {
    throw new Error('MONGODB_TEST_URI must be a valid MongoDB URI.');
  }

  if (!['mongodb:', 'mongodb+srv:'].includes(parsed.protocol)) {
    throw new Error('MONGODB_TEST_URI must use mongodb:// or mongodb+srv://.');
  }

  let databaseName;
  try {
    databaseName = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
  } catch {
    throw new Error('MONGODB_TEST_URI contains an invalid database path.');
  }

  if (!APPROVED_DATABASE_NAMES.has(databaseName)) {
    throw new Error(
      'MONGODB_TEST_URI must target only fasty_integration_test or fasty-integration-test.'
    );
  }
  return databaseName;
}

function safeConnectionError(error) {
  const code = error?.code ? ` (${String(error.code)})` : '';
  return `MongoDB integration connection failed${code}. Check the isolated test database and network access.`;
}

function sameKey(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function indexMatches(actual, expected) {
  return sameKey(actual.key, expected.key)
    && Boolean(actual.unique) === Boolean(expected.unique)
    && (!expected.name || actual.name === expected.name);
}

async function ensureAndVerifyIndexes() {
  for (const definition of indexDefinitions) {
    await definition.model.createIndexes();
  }

  const verified = [];
  const conflicts = [];
  for (const definition of indexDefinitions) {
    const indexes = await definition.model.collection.listIndexes().toArray();
    const matching = indexes.find((index) => indexMatches(index, definition));
    const sameKeyConflict = indexes.find((index) => sameKey(index.key, definition.key));
    if (!matching) {
      conflicts.push(
        `${definition.label}: expected unique index ${JSON.stringify(definition.key)}`
        + (sameKeyConflict ? ` but found ${JSON.stringify(sameKeyConflict)}` : ' but none exists')
      );
    } else {
      verified.push(definition.label);
    }
  }

  if (conflicts.length) {
    throw new Error(`MongoDB index readiness failed: ${conflicts.join('; ')}`);
  }
  return {
    verified,
    notApplicable: [
      'payment reference: no unique index is declared by the current Order model'
    ]
  };
}

export function getApprovedDatabaseNames() {
  return [...APPROVED_DATABASE_NAMES];
}

export async function createMongoIntegrationContext() {
  const uri = process.env.MONGODB_TEST_URI?.trim();
  if (!uri) {
    throw new Error('MONGODB_TEST_URI is required; MONGODB_URI is never used by integration tests.');
  }

  const databaseName = databaseNameFromUri(uri);
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }

  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 5000,
      autoIndex: false
    });
    if (mongoose.connection.name !== databaseName) {
      throw new Error('MongoDB integration connection selected an unexpected database.');
    }
    const indexes = await ensureAndVerifyIndexes();
    const runId = `integration-${randomUUID()}`;

    async function reconnect() {
      await mongoose.connect(uri, {
        serverSelectionTimeoutMS: 5000,
        autoIndex: false
      });
      if (mongoose.connection.name !== databaseName) {
        await mongoose.disconnect().catch(() => {});
        throw new Error('MongoDB integration reconnect selected an unexpected database.');
      }
    }

    return {
      databaseName,
      db: mongoose.connection.db,
      models: {
        User,
        Product,
        Order,
        Promotion,
        IntegrationTestRecord
      },
      indexes,
      runId,
      async cleanupTestData() {
        await IntegrationTestRecord.deleteMany({ integrationRunId: runId });
      },
      async close() {
        if (mongoose.connection.readyState !== 0) {
          await mongoose.disconnect();
        }
      },
      reconnect
    };
  } catch (error) {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect().catch(() => {});
    }
    if (error?.message?.startsWith('MongoDB index readiness failed')
      || error?.message?.startsWith('MongoDB integration connection selected')) {
      throw error;
    }
    throw new Error(safeConnectionError(error));
  }
}

export { IntegrationTestRecord, TEST_COLLECTION_NAME };
