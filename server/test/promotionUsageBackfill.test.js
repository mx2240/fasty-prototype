import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { runPromotionUsageBackfill } from '../scripts/promotionUsageBackfill.js';

const promotionRecords = [
  { _id: 'promo-1', code: 'SAVE10' },
  { _id: 'promo-2', code: '' }
];

function makeHarness({
  databaseName = 'fasty_test',
  connectError,
  countError,
  updateError,
  transactionError,
  endSessionError,
  disconnectError
} = {}) {
  const state = {
    connected: false,
    disconnected: false,
    disconnectAttempted: false,
    sessionEnded: false,
    sessionEndAttempted: false,
    promotionsRead: 0,
    ordersCounted: 0,
    updates: [],
    logs: [],
    warnings: [],
    transactionStarted: false
  };

  const query = (value) => ({
    session() { return this; },
    lean() { return Promise.resolve(value); },
    exec() { return Promise.resolve(value); }
  });
  const dependencies = {
    dbMode: 'mongodb',
    mongodbUri: 'test-only-injected-uri',
    connect: async () => {
      if (connectError) throw connectError;
      state.connected = true;
    },
    disconnect: async () => {
      state.disconnectAttempted = true;
      if (disconnectError) throw disconnectError;
      state.disconnected = true;
    },
    getDatabaseName: () => databaseName,
    startSession: async () => ({
      withTransaction: async (callback) => {
        state.transactionStarted = true;
        try {
          if (transactionError) throw transactionError;
          await callback();
        } catch (error) {
          state.updates.length = 0;
          throw error;
        }
      },
      endSession: async () => {
        state.sessionEndAttempted = true;
        if (endSessionError) throw endSessionError;
        state.sessionEnded = true;
      }
    }),
    Promotion: {
      find: () => {
        state.promotionsRead += 1;
        return query(promotionRecords);
      },
      updateOne: async (filter, update, options) => {
        state.updates.push({ filter, update, options });
        if (updateError) throw updateError;
      }
    },
    Order: {
      countDocuments: (filter) => {
        state.ordersCounted += 1;
        if (countError) {
          return {
            session() { return this; },
            exec: async () => { throw countError; }
          };
        }
        const count = filter.$or.some((clause) => clause['promotion.code'] === 'SAVE10') ? 3 : 1;
        return query(count);
      }
    },
    log: (message) => state.logs.push(message),
    warn: (message) => state.warnings.push(message)
  };

  return { state, dependencies };
}

describe('promotion usage backfill safety', () => {
  it('defaults to a read-only dry run and reports database and intended update count', async () => {
    const { state, dependencies } = makeHarness();

    const result = await runPromotionUsageBackfill(dependencies);

    assert.deepEqual(result, { mode: 'dry-run', database: 'fasty_test', promotionsToUpdate: 2 });
    assert.equal(state.promotionsRead, 1);
    assert.equal(state.ordersCounted, 2);
    assert.equal(state.updates.length, 0);
    assert.match(state.logs[0], /database: fasty_test/);
    assert.match(state.logs[0], /would be updated: 2/);
    assert.equal(state.disconnected, true);
  });

  it('rejects apply without a database confirmation before connecting', async () => {
    const { state, dependencies } = makeHarness();

    await assert.rejects(
      runPromotionUsageBackfill({ ...dependencies, argv: ['--apply'] }),
      /requires --confirm-database/
    );
    assert.equal(state.connected, false);
    assert.equal(state.updates.length, 0);
  });

  it('rejects a confirmation that does not match the actual connected database', async () => {
    const { state, dependencies } = makeHarness();

    await assert.rejects(
      runPromotionUsageBackfill({
        ...dependencies,
        argv: ['--apply', '--confirm-database=fasty_production']
      }),
      /does not match/
    );
    assert.equal(state.connected, true);
    assert.equal(state.promotionsRead, 0);
    assert.equal(state.updates.length, 0);
    assert.equal(state.disconnected, true);
  });

  it('writes only when apply and the exact connected database are explicitly approved', async () => {
    const { state, dependencies } = makeHarness();

    const result = await runPromotionUsageBackfill({
      ...dependencies,
      argv: ['--apply', '--confirm-database', 'fasty_test']
    });

    assert.deepEqual(result, { mode: 'apply', database: 'fasty_test', promotionsUpdated: 2 });
    assert.equal(state.transactionStarted, true);
    assert.deepEqual(state.updates.map(({ update }) => update.$set.usageCount), [3, 1]);
    assert.ok(state.updates.every(({ options }) => options.session));
    assert.equal(state.sessionEnded, true);
    assert.equal(state.disconnected, true);
    assert.deepEqual(state.warnings, []);
  });

  it('preserves the successful result and warns if endSession fails after commit', async () => {
    const { state, dependencies } = makeHarness({ endSessionError: new Error('sensitive cleanup detail') });

    const result = await runPromotionUsageBackfill({
      ...dependencies,
      argv: ['--apply', '--confirm-database=fasty_test']
    });

    assert.deepEqual(result, { mode: 'apply', database: 'fasty_test', promotionsUpdated: 2 });
    assert.equal(state.sessionEndAttempted, true);
    assert.equal(state.disconnectAttempted, true);
    assert.equal(state.disconnected, true);
    assert.match(state.warnings[0], /migration committed successfully/);
    assert.doesNotMatch(state.warnings[0], /sensitive cleanup detail/);
  });

  it('preserves the successful result and warns if disconnect fails after commit', async () => {
    const { state, dependencies } = makeHarness({ disconnectError: new Error('sensitive cleanup detail') });

    const result = await runPromotionUsageBackfill({
      ...dependencies,
      argv: ['--apply', '--confirm-database=fasty_test']
    });

    assert.deepEqual(result, { mode: 'apply', database: 'fasty_test', promotionsUpdated: 2 });
    assert.equal(state.sessionEnded, true);
    assert.equal(state.disconnectAttempted, true);
    assert.equal(state.disconnected, false);
    assert.match(state.warnings[0], /migration committed successfully/);
    assert.doesNotMatch(state.warnings[0], /sensitive cleanup detail/);
  });

  it('preserves transaction failure when cleanup also fails and attempts both cleanup steps', async () => {
    const { state, dependencies } = makeHarness({
      transactionError: new Error('transaction failed'),
      endSessionError: new Error('sensitive endSession detail'),
      disconnectError: new Error('sensitive disconnect detail')
    });

    await assert.rejects(
      runPromotionUsageBackfill({
        ...dependencies,
        argv: ['--apply', '--confirm-database=fasty_test']
      }),
      /transaction failed/
    );
    assert.equal(state.sessionEndAttempted, true);
    assert.equal(state.disconnectAttempted, true);
    assert.equal(state.updates.length, 0);
    assert.match(state.warnings[0], /cleanup also failed/);
    assert.doesNotMatch(state.warnings[0], /sensitive .* detail/);
  });

  it('preserves transaction failure when cleanup succeeds', async () => {
    const { state, dependencies } = makeHarness({ transactionError: new Error('transaction failed') });

    await assert.rejects(
      runPromotionUsageBackfill({
        ...dependencies,
        argv: ['--apply', '--confirm-database=fasty_test']
      }),
      /transaction failed/
    );
    assert.equal(state.sessionEnded, true);
    assert.equal(state.disconnected, true);
    assert.equal(state.updates.length, 0);
    assert.deepEqual(state.warnings, []);
  });

  it('does not write when the database connection fails', async () => {
    const { state, dependencies } = makeHarness({ connectError: new Error('connection details') });

    await assert.rejects(runPromotionUsageBackfill(dependencies), /connection details/);
    assert.equal(state.promotionsRead, 0);
    assert.equal(state.updates.length, 0);
    assert.equal(state.disconnected, true);
  });

  it('does not write when calculating usage counts fails', async () => {
    const { state, dependencies } = makeHarness({ countError: new Error('count failed') });

    await assert.rejects(
      runPromotionUsageBackfill({
        ...dependencies,
        argv: ['--apply', '--confirm-database=fasty_test']
      }),
      /count failed/
    );
    assert.equal(state.transactionStarted, true);
    assert.equal(state.updates.length, 0);
    assert.equal(state.disconnected, true);
  });

  it('aborts transactional writes when an update fails', async () => {
    const { state, dependencies } = makeHarness({ updateError: new Error('update failed') });

    await assert.rejects(
      runPromotionUsageBackfill({
        ...dependencies,
        argv: ['--apply', '--confirm-database=fasty_test']
      }),
      /update failed/
    );
    assert.equal(state.updates.length, 0);
    assert.equal(state.disconnected, true);
  });
});
