import mongoose from 'mongoose';
import { env } from '../config/env.js';
import {
  beginMemoryTransaction,
  freezeMemoryDraft,
  publishMemoryTransaction
} from './memoryStore.js';
import {
  createTransactionContext,
  deactivateTransactionContext,
  getActiveTransactionContext,
  isActiveTransactionContext,
  runWithTransactionContext
} from './transactionContext.js';

let memoryQueue = Promise.resolve();

function nestedTransactionError() {
  const error = new Error('Nested transactions are not supported');
  error.name = 'NestedTransactionError';
  error.code = 'NESTED_TRANSACTION';
  return error;
}

async function acquireMemoryMutex() {
  let release;
  const previous = memoryQueue;
  memoryQueue = new Promise((resolve) => {
    release = resolve;
  });
  await previous;
  return release;
}

async function runMemoryTransaction(work) {
  const release = await acquireMemoryMutex();
  let draft = null;

  try {
    const transactionState = beginMemoryTransaction();
    draft = transactionState.draft;
    const context = createTransactionContext({ kind: 'memory', store: draft });
    let result;
    try {
      result = await runWithTransactionContext(context, () => work(context));
    } finally {
      deactivateTransactionContext(context);
    }
    publishMemoryTransaction(transactionState.base, draft);
    return result;
  } finally {
    if (draft) freezeMemoryDraft(draft);
    release();
  }
}

async function runMongoTransaction(work) {
  const session = await mongoose.startSession();
  const context = createTransactionContext({ kind: 'mongodb', session });
  let callbackError = null;
  let operationError = null;

  try {
    let result;
    await session.withTransaction(async () => {
      callbackError = null;
      try {
        result = await runWithTransactionContext(context, () => work(context));
      } catch (error) {
        callbackError = error;
        throw error;
      }
    });
    return result;
  } catch (error) {
    operationError = callbackError ?? error;
    throw operationError;
  } finally {
    deactivateTransactionContext(context);
    try {
      await session.endSession();
    } catch (cleanupError) {
      if (!operationError) throw cleanupError;
    }
  }
}

/**
 * Runs work inside one MongoDB session/transaction or one isolated memory
 * draft. Nested calls are rejected before any session or mutex is acquired.
 * MongoDB may retry the callback after a transient transaction error, so work
 * must be idempotent and must not perform non-idempotent external side effects
 * outside the supplied transaction context.
 */
export async function runInTransaction(work) {
  if (typeof work !== 'function') {
    throw new TypeError('runInTransaction requires a callback');
  }
  if (isActiveTransactionContext(getActiveTransactionContext())) {
    throw nestedTransactionError();
  }

  return env.dbMode === 'mongodb'
    ? runMongoTransaction(work)
    : runMemoryTransaction(work);
}
