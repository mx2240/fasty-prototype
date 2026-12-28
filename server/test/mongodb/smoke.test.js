import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import mongoose from 'mongoose';
import {
  createMongoIntegrationContext,
  IntegrationTestRecord,
  TEST_COLLECTION_NAME
} from './helper.js';

describe('MongoDB integration harness', () => {
  let context;
  let recordId;

  before(async () => {
    context = await createMongoIntegrationContext();
  });

  after(async () => {
    if (!context) return;
    await context.cleanupTestData();
    await context.close();
  });

  it('inserts, retrieves, reconnects, and cleans only its own test record', async () => {
    assert.ok(context.databaseName);
    assert.ok(context.indexes.verified.includes('customer email'));
    assert.ok(context.indexes.verified.includes('product barcode'));
    assert.ok(context.indexes.verified.includes('delivery-bag QR reference'));

    const created = await IntegrationTestRecord.create({
      integrationRunId: context.runId,
      marker: 'phase-1-smoke',
      payload: { collection: TEST_COLLECTION_NAME }
    });
    recordId = created._id;

    const firstRead = await IntegrationTestRecord.findById(recordId).lean();
    assert.equal(firstRead.marker, 'phase-1-smoke');
    assert.equal(firstRead.integrationRunId, context.runId);

    await context.close();
    assert.equal(mongoose.connection.readyState, 0);

    await context.reconnect();
    const afterReconnect = await IntegrationTestRecord.findById(recordId).lean();
    assert.equal(afterReconnect._id.toString(), recordId.toString());
    assert.equal(afterReconnect.integrationRunId, context.runId);

    await context.cleanupTestData();
    const afterCleanup = await IntegrationTestRecord.findById(recordId).lean();
    assert.equal(afterCleanup, null);
  });
});
