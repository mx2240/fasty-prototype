import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { beforeEach, describe, it } from 'node:test';
import { runInTransaction } from '../src/repositories/transaction.js';
import {
  memoryStore,
  MUTABLE_MEMORY_COLLECTIONS
} from '../src/repositories/memoryStore.js';
import { withOrderOperationLock } from '../src/repositories/orderOperationLock.js';

function snapshotMemory() {
  const snapshot = {};
  for (const collection of MUTABLE_MEMORY_COLLECTIONS) {
    snapshot[collection] = structuredClone(memoryStore[collection]);
  }
  return snapshot;
}

function deferred() {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe('memory transactions', () => {
  beforeEach(() => {
    memoryStore.reset();
  });

  it('publishes all draft changes after a successful callback', async () => {
    const product = memoryStore.products[0];
    const result = await runInTransaction(async (tx) => {
      assert.equal(tx.kind, 'memory');
      assert.ok(tx.store);
      assert.notEqual(memoryStore.products, product);
      memoryStore.products[0].stock = 321;
      memoryStore.orders.push({ id: 'tx-order', orderNumber: 'tx-order' });
      memoryStore.demoSessions.set('tx-session', { userId: 'tx-user' });
      memoryStore.paymentIdempotency.set('tx-key', { orderNumber: 'tx-order' });
      tx.store.promotions.push({ id: 'tx-promotion', code: 'TXPROMO' });
      return 'committed';
    });

    assert.equal(result, 'committed');
    assert.equal(memoryStore.products[0].stock, 321);
    assert.ok(memoryStore.orders.some((order) => order.orderNumber === 'tx-order'));
    assert.equal(memoryStore.demoSessions.get('tx-session').userId, 'tx-user');
    assert.deepEqual(memoryStore.paymentIdempotency.get('tx-key'), {
      orderNumber: 'tx-order'
    });
    assert.ok(memoryStore.promotions.some((promotion) => promotion.id === 'tx-promotion'));
  });

  it('rolls back every collection when the callback fails', async () => {
    const before = snapshotMemory();
    const failure = new Error('callback failed');

    await assert.rejects(
      runInTransaction(async (tx) => {
        tx.store.products.push({ id: 'tx-product' });
        tx.store.users.push({ id: 'tx-user' });
        tx.store.orders.push({ id: 'tx-order', orderNumber: 'tx-order' });
        tx.store.theme = { ...tx.store.theme, txMarker: 'draft' };
        tx.store.promotions.push({ id: 'tx-promotion' });
        tx.store.banners.push({ id: 'tx-banner' });
        tx.store.storeSettings.push({ id: 'tx-setting' });
        tx.store.inventoryMovements.push({ id: 'tx-movement' });
        tx.store.warehouseActivities.push({ id: 'tx-activity' });
        tx.store.demoSessions.set('tx-session', { userId: 'tx-user' });
        tx.store.paymentIdempotency.set('tx-key', { orderNumber: 'tx-order' });
        tx.store.paymentAttempts.push({ attemptId: 'tx-attempt' });
        throw failure;
      }),
      (error) => error === failure
    );

    assert.ok(isDeepStrictEqual(snapshotMemory(), before));
  });

  it('rejects nested transactions before running the inner callback or taking another lock', async () => {
    let innerRan = false;

    await runInTransaction(async () => {
      await assert.rejects(
        runInTransaction(async () => {
          innerRan = true;
        }),
        (error) => error?.name === 'NestedTransactionError'
          && error?.code === 'NESTED_TRANSACTION'
      );

      assert.throws(
        () => withOrderOperationLock('tx-order', async () => {}),
        (error) => error?.name === 'TransactionLockError'
          && error?.code === 'NESTED_TRANSACTION_LOCK'
      );
    });

    assert.equal(innerRan, false);

    const afterRejectedNesting = await runInTransaction(async () => 'next');
    assert.equal(afterRejectedNesting, 'next');
  });

  it('executes concurrent transactions in FIFO order without overwriting committed work', async () => {
    const events = [];
    const firstStarted = deferred();
    const releaseFirst = deferred();

    const first = runInTransaction(async () => {
      events.push('start-1');
      memoryStore.orders.push({ id: 'tx-1', orderNumber: 'tx-1' });
      firstStarted.resolve();
      await releaseFirst.promise;
      events.push('end-1');
    });

    await firstStarted.promise;

    const second = runInTransaction(async () => {
      events.push('start-2');
      memoryStore.orders.push({ id: 'tx-2', orderNumber: 'tx-2' });
    });
    const third = runInTransaction(async () => {
      events.push('start-3');
      memoryStore.orders.push({ id: 'tx-3', orderNumber: 'tx-3' });
    });

    assert.deepEqual(events, ['start-1']);
    releaseFirst.resolve();
    await Promise.all([first, second, third]);

    assert.deepEqual(events, ['start-1', 'end-1', 'start-2', 'start-3']);
    assert.deepEqual(
      memoryStore.orders.slice(-3).map((order) => order.orderNumber),
      ['tx-1', 'tx-2', 'tx-3']
    );
  });

  it('does not let a failed transaction affect a later successful transaction', async () => {
    const failure = new Error('first failed');

    await assert.rejects(
      runInTransaction(async () => {
        memoryStore.orders.push({ id: 'failed', orderNumber: 'failed' });
        throw failure;
      }),
      (error) => error === failure
    );

    await runInTransaction(async () => {
      memoryStore.orders.push({ id: 'succeeded', orderNumber: 'succeeded' });
    });

    assert.equal(memoryStore.orders.some((order) => order.orderNumber === 'failed'), false);
    assert.equal(memoryStore.orders.some((order) => order.orderNumber === 'succeeded'), true);
  });

  it('isolates nested objects and arrays from live state until commit', async () => {
    const firstProduct = memoryStore.products[0];
    const ordersBefore = memoryStore.orders.length;

    await assert.rejects(
      runInTransaction(async () => {
        memoryStore.products[0].draftMeta = { tags: ['draft'], detail: { count: 2 } };
        memoryStore.products[0].draftMeta.tags.push('second');
        memoryStore.orders.push({ id: 'draft-order', items: [{ quantity: 2 }] });
        throw new Error('discard');
      })
    );

    assert.equal(firstProduct.draftMeta, undefined);
    assert.equal(memoryStore.orders.length, ordersBefore);
    assert.equal('draftMeta' in memoryStore.products[0], false);

    await runInTransaction(async () => {
      memoryStore.products[0].draftMeta = { tags: ['committed'], detail: { count: 1 } };
      memoryStore.orders.push({ id: 'committed-order', items: [{ quantity: 1 }] });
    });

    assert.deepEqual(memoryStore.products[0].draftMeta, {
      tags: ['committed'],
      detail: { count: 1 }
    });
    assert.equal(memoryStore.orders.at(-1).id, 'committed-order');
    assert.equal(firstProduct.draftMeta, undefined);
  });

  it('publishes nothing before the callback completes', async () => {
    const started = deferred();
    const release = deferred();
    const ordersBefore = memoryStore.orders.length;
    const originalStock = memoryStore.products[0].stock;

    const transaction = runInTransaction(async () => {
      memoryStore.products[0].stock = 999;
      memoryStore.orders.push({ id: 'pending-order' });
      started.resolve();
      await release.promise;
    });

    await started.promise;

    assert.equal(memoryStore.products[0].stock, originalStock);
    assert.equal(memoryStore.orders.length, ordersBefore);
    assert.equal(memoryStore.orders.some((order) => order.id === 'pending-order'), false);

    release.resolve();
    await transaction;

    assert.equal(memoryStore.products[0].stock, 999);
    assert.equal(memoryStore.orders.at(-1).id, 'pending-order');
  });

  it('refuses publication when a live collection changed during the transaction', async () => {
    const started = deferred();
    const release = deferred();
    const ordersBefore = memoryStore.orders.length;

    const transaction = runInTransaction(async () => {
      memoryStore.orders.push({ id: 'draft-order' });
      started.resolve();
      await release.promise;
    });

    await started.promise;
    memoryStore.orders.push({ id: 'live-write' });
    release.resolve();

    await assert.rejects(
      transaction,
      (error) => error?.name === 'MemoryTransactionConflictError'
        && error?.code === 'MEMORY_TRANSACTION_CONFLICT'
    );

    assert.equal(memoryStore.orders.length, ordersBefore + 1);
    assert.equal(memoryStore.orders.at(-1).id, 'live-write');
    assert.equal(memoryStore.orders.some((order) => order.id === 'draft-order'), false);
  });

  it('rejects mutations through retained array, object, Map and Date references', async () => {
    memoryStore.demoSessions.set('seed-session', {
      userId: 'seed-user',
      createdAt: new Date('2026-01-01T00:00:00.000Z')
    });
    const retainedOrders = memoryStore.orders;
    const retainedProduct = memoryStore.products[0];
    const retainedSessions = memoryStore.demoSessions;
    const retainedSession = retainedSessions.get('seed-session');
    const retainedDate = retainedSession.createdAt;
    const originalStock = retainedProduct.stock;
    const ordersBefore = retainedOrders.length;

    const failure = new Error('rollback after retained writes');
    await assert.rejects(
      runInTransaction(async () => {
        assert.throws(
          () => retainedOrders.push({ id: 'retained-array-leak' }),
          TypeError
        );
        assert.throws(() => {
          retainedProduct.stock = 999;
        }, TypeError);
        assert.throws(
          () => retainedSessions.set('retained-map-leak', { userId: 'leak' }),
          (error) => error?.code === 'FROZEN_MEMORY_REFERENCE'
        );
        assert.throws(
          () => retainedDate.setTime(0),
          (error) => error?.code === 'FROZEN_MEMORY_REFERENCE'
        );
        throw failure;
      }),
      (error) => error === failure
    );

    assert.equal(memoryStore.products[0].stock, originalStock);
    assert.equal(memoryStore.orders.length, ordersBefore);
    assert.equal(memoryStore.orders.some((order) => order.id === 'retained-array-leak'), false);
    assert.equal(memoryStore.demoSessions.has('retained-map-leak'), false);
    assert.equal(
      memoryStore.demoSessions.get('seed-session').createdAt.toISOString(),
      '2026-01-01T00:00:00.000Z'
    );
  });

  it('rejects deleteProperty, defineProperty and unsupported top-level writes', async () => {
    const failure = new Error('rollback after unsupported operations');
    const expectedOperationError = (error) => error?.name === 'MemoryStoreOperationError'
      && error?.code === 'UNSUPPORTED_MEMORY_STORE_OPERATION';

    await assert.rejects(
      runInTransaction(async () => {
        assert.throws(() => {
          delete memoryStore.orders;
        }, expectedOperationError);
        assert.throws(
          () => Object.defineProperty(memoryStore, 'orders', { value: [] }),
          expectedOperationError
        );
        assert.throws(() => {
          memoryStore.unsupportedTopLevel = { value: true };
        }, expectedOperationError);
        throw failure;
      }),
      (error) => error === failure
    );

    assert.equal(Object.hasOwn(memoryStore, 'unsupportedTopLevel'), false);
    assert.ok(Array.isArray(memoryStore.orders));
    assert.throws(() => {
      delete memoryStore.orders;
    }, expectedOperationError);
    assert.throws(
      () => Object.defineProperty(memoryStore, 'orders', { value: [] }),
      expectedOperationError
    );
  });

  it('invalidates escaped draft array, object, Map and Date references after commit', async () => {
    let escapedOrders;
    let escapedOrder;
    let escapedDraft;
    let escapedSessions;
    let escapedSession;
    let escapedDate;

    await runInTransaction(async (tx) => {
      escapedDraft = tx.store;
      const record = {
        id: 'escaped-order',
        orderNumber: 'escaped-order',
        meta: { tags: ['committed'] },
        createdAt: new Date('2026-02-01T00:00:00.000Z')
      };
      memoryStore.orders.push(record);
      escapedOrders = memoryStore.orders;
      escapedOrder = memoryStore.orders.find((order) => order.id === 'escaped-order');

      memoryStore.demoSessions.set('escaped-session', {
        userId: 'escaped-user',
        createdAt: new Date('2026-02-01T00:00:00.000Z')
      });
      escapedSessions = memoryStore.demoSessions;
      escapedSession = memoryStore.demoSessions.get('escaped-session');
      escapedDate = escapedSession.createdAt;
    });

    assert.throws(() => escapedOrders.push({ id: 'late-order' }), TypeError);
    assert.throws(() => {
      escapedOrder.meta.tags.push('late-tag');
    }, TypeError);
    assert.throws(() => {
      escapedOrder.status = 'late-status';
    }, TypeError);
    assert.throws(() => {
      escapedDraft.theme = { key: 'late-theme' };
    }, TypeError);
    assert.throws(
      () => escapedSessions.set('late-session', { userId: 'late' }),
      (error) => error?.code === 'FROZEN_MEMORY_REFERENCE'
    );
    assert.throws(
      () => escapedDate.setTime(0),
      (error) => error?.code === 'FROZEN_MEMORY_REFERENCE'
    );

    assert.equal(memoryStore.orders.some((order) => order.id === 'late-order'), false);
    assert.deepEqual(
      memoryStore.orders.find((order) => order.id === 'escaped-order').meta.tags,
      ['committed']
    );
    assert.equal(memoryStore.demoSessions.has('late-session'), false);
    assert.equal(
      memoryStore.demoSessions.get('escaped-session').createdAt.toISOString(),
      '2026-02-01T00:00:00.000Z'
    );
  });

  it('invalidates escaped draft references after rollback', async () => {
    let escapedOrders;
    let escapedOrder;
    let escapedSessions;
    let escapedDate;
    const failure = new Error('force rollback');
    const ordersBefore = memoryStore.orders.length;

    await assert.rejects(
      runInTransaction(async () => {
        memoryStore.orders.push({
          id: 'rollback-order',
          createdAt: new Date('2026-03-01T00:00:00.000Z')
        });
        escapedOrders = memoryStore.orders;
        escapedOrder = memoryStore.orders.find((order) => order.id === 'rollback-order');

        memoryStore.demoSessions.set('rollback-session', {
          userId: 'rollback-user',
          createdAt: new Date('2026-03-01T00:00:00.000Z')
        });
        escapedSessions = memoryStore.demoSessions;
        escapedDate = memoryStore.demoSessions.get('rollback-session').createdAt;
        throw failure;
      }),
      (error) => error === failure
    );

    assert.throws(() => escapedOrders.push({ id: 'late-rollback-order' }), TypeError);
    assert.throws(() => {
      escapedOrder.status = 'mutated';
    }, TypeError);
    assert.throws(
      () => escapedSessions.set('late-rollback-session', { userId: 'late' }),
      (error) => error?.code === 'FROZEN_MEMORY_REFERENCE'
    );
    assert.throws(
      () => escapedDate.setTime(0),
      (error) => error?.code === 'FROZEN_MEMORY_REFERENCE'
    );

    assert.equal(memoryStore.orders.length, ordersBefore);
    assert.equal(memoryStore.orders.some((order) => order.id === 'rollback-order'), false);
    assert.equal(memoryStore.demoSessions.has('rollback-session'), false);
  });

  it('preserves an outside writer change to an unrelated collection during commit', async () => {
    const started = deferred();
    const release = deferred();
    const originalStock = memoryStore.products[0].stock;

    const transaction = runInTransaction(async () => {
      memoryStore.orders.push({ id: 'tx-unrelated', orderNumber: 'tx-unrelated' });
      started.resolve();
      await release.promise;
    });

    await started.promise;
    assert.equal(
      memoryStore.orders.some((order) => order.id === 'tx-unrelated'),
      false
    );
    memoryStore.products[0].stock = originalStock + 50;
    release.resolve();
    await transaction;

    assert.ok(memoryStore.orders.some((order) => order.id === 'tx-unrelated'));
    assert.equal(memoryStore.products[0].stock, originalStock + 50);
  });

  it('publishes no changed collections when one of several changed collections conflicts', async () => {
    const started = deferred();
    const release = deferred();
    const originalStock = memoryStore.products[0].stock;
    const ordersBefore = memoryStore.orders.length;

    const transaction = runInTransaction(async () => {
      memoryStore.products[0].stock = originalStock + 100;
      memoryStore.orders.push({ id: 'tx-conflict-multi', orderNumber: 'tx-conflict-multi' });
      started.resolve();
      await release.promise;
    });

    await started.promise;
    memoryStore.products[0].stock = originalStock + 25;
    release.resolve();

    await assert.rejects(
      transaction,
      (error) => error?.code === 'MEMORY_TRANSACTION_CONFLICT'
    );

    assert.equal(memoryStore.products[0].stock, originalStock + 25);
    assert.equal(memoryStore.orders.length, ordersBefore);
    assert.equal(
      memoryStore.orders.some((order) => order.id === 'tx-conflict-multi'),
      false
    );
  });

  it('leaves every collection unchanged when publication fails after validation', async () => {
    const originalStock = memoryStore.products[0].stock;
    const originalTheme = structuredClone(memoryStore.theme);
    const ordersBefore = memoryStore.orders.length;

    await assert.rejects(
      runInTransaction(async () => {
        memoryStore.products[0].stock = originalStock + 200;
        memoryStore.orders.push({
          id: 'tx-publication-failure',
          orderNumber: 'tx-publication-failure'
        });
        memoryStore.theme = {
          ...memoryStore.theme,
          uncloneable: () => 'cannot be published'
        };
      }),
      (error) => error?.name === 'DataCloneError'
    );

    assert.equal(memoryStore.products[0].stock, originalStock);
    assert.equal(memoryStore.orders.length, ordersBefore);
    assert.equal(
      memoryStore.orders.some((order) => order.id === 'tx-publication-failure'),
      false
    );
    assert.deepEqual(memoryStore.theme, originalTheme);
  });

  it('allows new transactions and locks from an async callback after completion', async () => {
    let releaseGate;
    const gate = new Promise((resolve) => {
      releaseGate = resolve;
    });
    let continuation;

    await runInTransaction(async () => {
      continuation = (async () => {
        await gate;
        const transactionResult = await runInTransaction(async () => 'allowed');
        const lockResult = await withOrderOperationLock(
          'stale-context-order',
          async () => 'locked'
        );
        return { transactionResult, lockResult };
      })();
    });

    releaseGate();
    assert.deepEqual(await continuation, {
      transactionResult: 'allowed',
      lockResult: 'locked'
    });
  });

  it('keeps independent concurrent async contexts isolated', async () => {
    const firstStarted = deferred();
    const releaseFirst = deferred();

    const first = runInTransaction(async () => {
      firstStarted.resolve();
      await releaseFirst.promise;
      return 'first';
    });
    await firstStarted.promise;

    const independent = (async () => {
      await Promise.resolve();
      const lockResult = await withOrderOperationLock('independent-lock', async () => 'locked');
      const transactionResult = await runInTransaction(async () => 'independent');
      return { lockResult, transactionResult };
    })();

    releaseFirst.resolve();
    assert.equal(await first, 'first');
    assert.deepEqual(await independent, {
      lockResult: 'locked',
      transactionResult: 'independent'
    });
  });

  it('rejects nested transactions before waiting on the memory mutex', async () => {
    await runInTransaction(async () => {
      const outcome = await Promise.race([
        runInTransaction(async () => 'never').then(
          () => ({ resolved: true }),
          (error) => ({ error })
        ),
        new Promise((resolve) => {
          setTimeout(() => resolve({ timeout: true }), 100);
        })
      ]);

      assert.equal(outcome.timeout, undefined);
      assert.equal(outcome.error?.name, 'NestedTransactionError');
      assert.equal(outcome.error?.code, 'NESTED_TRANSACTION');
    });
  });
});
