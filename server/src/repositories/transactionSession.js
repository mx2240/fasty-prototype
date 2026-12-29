import {
  getActiveTransactionContext,
  isActiveTransactionContext
} from './transactionContext.js';

export function isInActiveTransaction() {
  return isActiveTransactionContext(getActiveTransactionContext());
}

export function getActiveMongoSession() {
  const context = getActiveTransactionContext();
  if (!context || !isActiveTransactionContext(context)) return undefined;
  return context.kind === 'mongodb' ? context.session : undefined;
}

export function resolveMongoSession(session) {
  return session || getActiveMongoSession();
}

export function sessionOptions(session) {
  const resolved = resolveMongoSession(session);
  return resolved ? { session: resolved } : {};
}

export function applySession(query, session) {
  const resolved = resolveMongoSession(session);
  return resolved ? query.session(resolved) : query;
}
