import {
  getActiveTransactionContext,
  isActiveTransactionContext
} from './transactionContext.js';

const locks = new Map();

/**
 * Process-local serialization used by memory mode. MongoDB uses transactions
 * and stateVersion predicates instead; this lock keeps the two modes equally
 * strict for operations that compete on one order.
 */
export function withOrderOperationLock(orderNumber, work) {
  if (isActiveTransactionContext(getActiveTransactionContext())) {
    const error = new Error('Order operation locks cannot be acquired inside a transaction');
    error.name = 'TransactionLockError';
    error.code = 'NESTED_TRANSACTION_LOCK';
    throw error;
  }

  const previous = locks.get(orderNumber);
  const current = (previous || Promise.resolve()).then(work, work);
  const guarded = current.finally(() => {
    if (locks.get(orderNumber) === guarded) locks.delete(orderNumber);
  });
  locks.set(orderNumber, guarded);
  return guarded;
}
