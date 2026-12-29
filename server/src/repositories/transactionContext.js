import { AsyncLocalStorage } from 'node:async_hooks';

const transactionStorage = new AsyncLocalStorage();
const activeContexts = new WeakSet();

export function createTransactionContext(value) {
  const context = Object.freeze(value);
  activeContexts.add(context);
  return context;
}

export function deactivateTransactionContext(context) {
  activeContexts.delete(context);
}

export function isActiveTransactionContext(context) {
  return Boolean(context) && activeContexts.has(context);
}

export function getActiveTransactionContext() {
  return transactionStorage.getStore();
}

export function runWithTransactionContext(context, work) {
  return transactionStorage.run(context, work);
}

export function runWithoutTransactionContext(work) {
  return transactionStorage.exit(work);
}
