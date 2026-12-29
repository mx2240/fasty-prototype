import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, afterEach, before, describe, it } from 'node:test';

process.env.NODE_ENV = 'test';
process.env.DB_MODE = 'mongodb';

let context;
let createMongoIntegrationContext;
let IntegrationTestRecord;
let mongoose;
let runInTransaction;

function marker(label) {
  return `transaction-${label}-${randomUUID()}`;
}

function record(label, overrides = {}) {
  return {
    integrationRunId: context.runId,
    marker: marker(label),
    payload: { label },
    ...overrides
  };
}

describe('MongoDB transactions', () => {
  before(async () => {
    ({ createMongoIntegrationContext, IntegrationTestRecord } = await import('./helper.js'));
    ({ default: mongoose } = await import('mongoose'));
    ({ runInTransaction } = await import('../../src/repositories/transaction.js'));
    context = await createMongoIntegrationContext();
  });

  afterEach(async () => {
    if (context) await context.cleanupTestData();
  });

  after(async () => {
    if (context) await context.close();
  });

  it('commits database changes after a successful callback using the supplied session', async () => {
    const entry = record('commit');
    let suppliedSession;

    const result = await runInTransaction(async (tx) => {
      assert.equal(tx.kind, 'mongodb');
      assert.ok(tx.session);
      suppliedSession = tx.session;
      await IntegrationTestRecord.create([entry], { session: tx.session });
      return 'committed';
    });

    assert.equal(result, 'committed');
    assert.ok(suppliedSession);
    const persisted = await IntegrationTestRecord.findOne({ marker: entry.marker }).lean();
    assert.ok(persisted);
    assert.equal(persisted.marker, entry.marker);
  });

  it('rolls back database changes when the callback fails', async () => {
    const entry = record('rollback');
    const failure = new Error('force rollback');

    await assert.rejects(
      runInTransaction(async (tx) => {
        await IntegrationTestRecord.create([entry], { session: tx.session });
        throw failure;
      }),
      (error) => error === failure
    );

    const persisted = await IntegrationTestRecord.findOne({ marker: entry.marker }).lean();
    assert.equal(persisted, null);
  });

  it('rejects nested transactions before running the inner callback', async () => {
    let innerRan = false;
    const outerEntry = record('outer');
    const innerEntry = record('inner');

    await runInTransaction(async (tx) => {
      await assert.rejects(
        runInTransaction(async (innerTx) => {
          innerRan = true;
          await IntegrationTestRecord.create([innerEntry], { session: innerTx.session });
        }),
        (error) => error?.name === 'NestedTransactionError'
          && error?.code === 'NESTED_TRANSACTION'
      );
      await IntegrationTestRecord.create([outerEntry], { session: tx.session });
    });

    assert.equal(innerRan, false);
    assert.ok(await IntegrationTestRecord.findOne({ marker: outerEntry.marker }).lean());
    assert.equal(await IntegrationTestRecord.findOne({ marker: innerEntry.marker }).lean(), null);
  });

  it('ends the session after both successful and failed transactions', async () => {
    let successSession;
    let failureSession;
    const failure = new Error('failure for cleanup');

    await runInTransaction(async (tx) => {
      successSession = tx.session;
      assert.equal(successSession.hasEnded, false);
      await IntegrationTestRecord.create([record('cleanup-success')], { session: tx.session });
    });
    assert.equal(successSession.hasEnded, true);

    await assert.rejects(
      runInTransaction(async (tx) => {
        failureSession = tx.session;
        assert.equal(failureSession.hasEnded, false);
        await IntegrationTestRecord.create([record('cleanup-failure')], { session: tx.session });
        throw failure;
      }),
      (error) => error === failure
    );
    assert.equal(failureSession.hasEnded, true);
  });

  it('opens exactly one session for a transaction and uses it throughout', async () => {
    const originalStartSession = mongoose.startSession;
    let starts = 0;
    let firstSession;
    let secondSession;

    mongoose.startSession = function trackedStartSession(...args) {
      starts += 1;
      return originalStartSession.apply(this, args);
    };

    try {
      await runInTransaction(async (tx) => {
        firstSession = tx.session;
        await IntegrationTestRecord.findOne({ marker: 'never-created' }).session(tx.session).lean();
        secondSession = tx.session;
        await IntegrationTestRecord.create([record('one-session')], { session: tx.session });
      });
    } finally {
      mongoose.startSession = originalStartSession;
    }

    assert.equal(starts, 1);
    assert.equal(firstSession, secondSession);
  });

  it('preserves the operation error when session cleanup also fails', async () => {
    const failure = new Error('operation failure');
    const cleanupFailure = new Error('cleanup failure');

    await assert.rejects(
      runInTransaction(async (tx) => {
        const endSession = tx.session.endSession.bind(tx.session);
        tx.session.endSession = async () => {
          await endSession();
          throw cleanupFailure;
        };
        await IntegrationTestRecord.create([record('cleanup-error')], { session: tx.session });
        throw failure;
      }),
      (error) => error === failure
    );
  });

  it('surfaces a cleanup failure after successful work and commit', async () => {
    const cleanupFailure = new Error('cleanup failure after commit');
    const entry = record('cleanup-success-error');
    let suppliedSession;

    await assert.rejects(
      runInTransaction(async (tx) => {
        suppliedSession = tx.session;
        const endSession = tx.session.endSession.bind(tx.session);
        tx.session.endSession = async () => {
          await endSession();
          throw cleanupFailure;
        };
        await IntegrationTestRecord.create([entry], { session: tx.session });
        return 'committed';
      }),
      (error) => error === cleanupFailure
    );

    assert.equal(suppliedSession.hasEnded, true);
    assert.ok(await IntegrationTestRecord.findOne({ marker: entry.marker }).lean());
  });

  it('rejects nested transactions before creating another MongoDB session', async () => {
    const originalStartSession = mongoose.startSession;
    let starts = 0;
    let innerRan = false;

    mongoose.startSession = function trackedStartSession(...args) {
      starts += 1;
      return originalStartSession.apply(this, args);
    };

    try {
      await runInTransaction(async (tx) => {
        const outerSession = tx.session;
        await assert.rejects(
          runInTransaction(async (innerTx) => {
            innerRan = true;
            await IntegrationTestRecord.create([record('nested-session')], {
              session: innerTx.session
            });
          }),
          (error) => error?.name === 'NestedTransactionError'
            && error?.code === 'NESTED_TRANSACTION'
        );

        assert.equal(innerRan, false);
        assert.equal(starts, 1);
        assert.equal(tx.session, outerSession);
        await IntegrationTestRecord.create([record('nested-before-session')], {
          session: tx.session
        });
      });
    } finally {
      mongoose.startSession = originalStartSession;
    }

    assert.equal(starts, 1);
  });
});
