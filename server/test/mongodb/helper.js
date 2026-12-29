import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { User } from '../../src/models/User.js';
import { Product } from '../../src/models/Product.js';
import { Order } from '../../src/models/Order.js';
import { PaymentAttempt } from '../../src/models/PaymentAttempt.js';
import { CheckoutIdempotency } from '../../src/models/CheckoutIdempotency.js';
import { Promotion } from '../../src/models/Promotion.js';
import { seedDatabaseIfMongo } from '../../src/config/seed.js';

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
    name: 'unique_delivery_bag_qr_reference',
    partialFilterExpression: {
      'warehouse.bags.qrReference': { $type: 'string', $gt: '' }
    }
  },
  {
    model: Order,
    label: 'delivery-bag ID',
    key: { 'warehouse.bags.bagId': 1 },
    unique: true,
    name: 'unique_delivery_bag_id',
    partialFilterExpression: {
      'warehouse.bags.bagId': { $type: 'string', $gt: '' }
    }
  },
  {
    model: Order,
    label: 'active pickup PIN',
    key: { 'warehouse.pickupPin': 1 },
    unique: true,
    name: 'unique_active_pickup_pin'
  },
  { model: Order, label: 'order number', key: { orderNumber: 1 }, unique: true },
  {
    model: PaymentAttempt,
    label: 'payment attempt ID',
    key: { attemptId: 1 },
    unique: true,
    name: 'unique_payment_attempt_id'
  },
  {
    model: PaymentAttempt,
    label: 'payment attempt idempotency',
    key: { orderNumber: 1, customerId: 1, idempotencyKey: 1 },
    unique: true,
    name: 'unique_payment_attempt_idempotency',
    partialFilterExpression: {
      idempotencyKey: { $type: 'string', $gt: '' }
    }
  },
  {
    model: PaymentAttempt,
    label: 'payment reference',
    key: { paymentReference: 1 },
    unique: true,
    name: 'unique_payment_reference',
    partialFilterExpression: {
      paymentReference: { $type: 'string', $gt: '' }
    }
  },
  {
    model: PaymentAttempt,
    label: 'current payment attempt per order',
    key: { orderNumber: 1 },
    unique: true,
    name: 'unique_current_payment_attempt_per_order',
    partialFilterExpression: { isCurrent: true }
  },
  {
    model: CheckoutIdempotency,
    label: 'checkout idempotency',
    key: { customerId: 1, idempotencyKey: 1 },
    unique: true,
    name: 'unique_checkout_idempotency'
  }
];

export function databaseNameFromUri(uri) {
  if (!/^mongodb(?:\+srv)?:\/\//.test(uri)) {
    throw new Error('MONGODB_TEST_URI must use mongodb:// or mongodb+srv://.');
  }

  let client;
  try {
    // MongoClient uses the MongoDB driver's parser, which supports standard
    // connection strings with multiple comma-separated hosts.
    client = new mongoose.mongo.MongoClient(uri);
  } catch {
    throw new Error('MONGODB_TEST_URI must be a valid MongoDB URI.');
  }

  if (!client.options.credentials) {
    throw new Error('MONGODB_TEST_URI must include MongoDB credentials.');
  }

  const pathMatch = uri.match(/^mongodb(?:\+srv)?:\/\/[^/?#]*(?:\/([^?#]*))?(?:[?#]|$)/);
  const encodedDatabaseName = pathMatch?.[1];
  if (!encodedDatabaseName) {
    throw new Error('MONGODB_TEST_URI must include a database name.');
  }

  let databaseName;
  try {
    databaseName = decodeURIComponent(encodedDatabaseName);
  } catch {
    throw new Error('MONGODB_TEST_URI contains an invalid database path.');
  }

  if (!APPROVED_DATABASE_NAMES.has(databaseName)) {
    throw new Error(
      'MONGODB_TEST_URI must target only fasty_integration_test or fasty-integration-test.'
    );
  }
  client.close().catch(() => {});
  return databaseName;
}

function sanitizeDiagnosticText(value, uri) {
  let text = String(value ?? '');
  const sensitiveValues = [uri];
  const authority = uri.match(/^mongodb(?:\+srv)?:\/\/([^/?#]*)/);
  const userInfo = authority?.[1]?.match(/^(.*)@/)?.[1];
  if (userInfo) {
    sensitiveValues.push(userInfo);
    try {
      sensitiveValues.push(decodeURIComponent(userInfo));
    } catch {
      // The MongoDB driver will report malformed credentials separately.
    }
  }

  for (const valueToRedact of sensitiveValues) {
    if (valueToRedact) {
      text = text.split(valueToRedact).join('[redacted]');
    }
  }

  return text.replace(/mongodb(?:\+srv)?:\/\/\S+/gi, '[redacted MongoDB URI]');
}

function failureCategory(error) {
  const code = Number(error?.code);
  const codeName = String(error?.codeName || '').toLowerCase();
  const name = String(error?.name || '').toLowerCase();
  const message = String(error?.message || '').toLowerCase();

  if (code === 67 || codeName.includes('index')) return 'database/index setup';
  if (code === 13 || codeName.includes('unauthorized')) return 'database authorization';
  if (code === 18 || codeName.includes('authentication')) return 'authentication';
  if (/certificate|tls|ssl/.test(`${name} ${message}`)) return 'TLS';
  if (/enotfound|name or service not known|getaddrinfo/.test(message)) return 'DNS';
  if (/econnrefused|ehostunreach|etimedout|network is unreachable/.test(message)) return 'TCP';
  if (name.includes('serverselection')) return 'server selection';
  return 'unknown';
}

function nestedErrorDetails(error, uri) {
  const details = [];
  if (error?.cause) {
    details.push(
      `cause=${error.cause.name || 'Error'}: ${sanitizeDiagnosticText(error.cause.message, uri)}`
    );
  }
  if (error?.reason?.type) {
    details.push(`reasonType=${sanitizeDiagnosticText(error.reason.type, uri)}`);
  }
  if (error?.reason?.servers instanceof Map) {
    for (const [address, server] of error.reason.servers) {
      const nested = server.error;
      details.push(
        `server=${sanitizeDiagnosticText(address, uri)}`
        + (nested
          ? ` error=${nested.name || 'Error'}: ${sanitizeDiagnosticText(nested.message, uri)}`
          : '')
      );
    }
  }
  return details;
}

function safeConnectionError(error, uri) {
  const code = Number.isInteger(Number(error?.code)) ? Number(error.code) : 'none';
  const codeName = error?.codeName ? sanitizeDiagnosticText(error.codeName, uri) : 'none';
  const message = sanitizeDiagnosticText(error?.message || 'No error message', uri);
  const nested = nestedErrorDetails(error, uri);
  const details = [
    `category=${failureCategory(error)}`,
    `name=${error?.name || 'Error'}`,
    `code=${code}`,
    `codeName=${codeName}`,
    `message=${message}`,
    ...nested
  ];
  return `MongoDB integration connection failed: ${details.join('; ')}`;
}

function sameKey(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function indexMatches(actual, expected) {
  return sameKey(actual.key, expected.key)
    && Boolean(actual.unique) === Boolean(expected.unique)
    && (!expected.name || actual.name === expected.name)
    && (!expected.partialFilterExpression
      || sameKey(actual.partialFilterExpression, expected.partialFilterExpression));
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
    notApplicable: []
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
    await seedDatabaseIfMongo();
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
        PaymentAttempt,
        CheckoutIdempotency,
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
    throw new Error(safeConnectionError(error, uri));
  }
}

export { IntegrationTestRecord, TEST_COLLECTION_NAME };
