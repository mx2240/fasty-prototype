import { isDeepStrictEqual } from 'node:util';
import {
  SAMPLE_PRODUCTS,
  SAMPLE_USERS,
  SAMPLE_ORDERS,
  INITIAL_THEME,
  SAMPLE_PROMOTIONS,
  SAMPLE_BANNERS,
  SAMPLE_STORE_SETTINGS
} from '../data/sampleData.js';
import { barcodeFromSeed } from '../utils/barcode.js';
import {
  getActiveTransactionContext,
  isActiveTransactionContext
} from './transactionContext.js';

const clone = (value) => JSON.parse(JSON.stringify(value));

export const MUTABLE_MEMORY_COLLECTIONS = Object.freeze([
  'products',
  'users',
  'orders',
  'theme',
  'promotions',
  'banners',
  'storeSettings',
  'inventoryMovements',
  'warehouseActivities',
  'demoSessions',
  'paymentIdempotency',
  'paymentAttempts',
  'checkoutIdempotency'
]);

const mutableCollectionSet = new Set(MUTABLE_MEMORY_COLLECTIONS);
const MAP_MUTATORS = ['set', 'delete', 'clear'];
const DATE_MUTATORS = [
  'setTime',
  'setMilliseconds',
  'setSeconds',
  'setMinutes',
  'setHours',
  'setDate',
  'setMonth',
  'setFullYear',
  'setYear',
  'setUTCSeconds',
  'setUTCMinutes',
  'setUTCHours',
  'setUTCDate',
  'setUTCMonth',
  'setUTCFullYear',
  'setUTCMilliseconds'
];

function createInitialCollections() {
  return {
    products: clone(SAMPLE_PRODUCTS).map((product, index, products) => ({
      ...product,
      barcode: product.barcode || barcodeFromSeed(
        product.id || product.slug || index,
        new Set(products.map((item) => item.barcode).filter(Boolean))
      )
    })),
    users: clone(SAMPLE_USERS),
    orders: clone(SAMPLE_ORDERS),
    theme: clone(INITIAL_THEME),
    promotions: clone(SAMPLE_PROMOTIONS),
    banners: clone(SAMPLE_BANNERS),
    storeSettings: clone(SAMPLE_STORE_SETTINGS),
    inventoryMovements: [],
    warehouseActivities: [],
    demoSessions: new Map(),
    paymentIdempotency: new Map(),
    paymentAttempts: [],
    checkoutIdempotency: []
  };
}

function cloneCollections(source) {
  const copy = {};
  for (const collection of MUTABLE_MEMORY_COLLECTIONS) {
    copy[collection] = structuredClone(source[collection]);
  }
  return copy;
}

let liveStore = createInitialCollections();

function inactiveTransactionError() {
  const error = new Error('The memory transaction is no longer active');
  error.name = 'InactiveTransactionError';
  error.code = 'INACTIVE_TRANSACTION';
  return error;
}

function unsupportedOperationError(property) {
  const error = new Error(
    `Unsupported memory store operation on property "${String(property)}"`
  );
  error.name = 'MemoryStoreOperationError';
  error.code = 'UNSUPPORTED_MEMORY_STORE_OPERATION';
  return error;
}

function memoryConflictError(collection) {
  const error = new Error(
    `Memory collection "${collection}" changed outside the transaction before it could commit`
  );
  error.name = 'MemoryTransactionConflictError';
  error.code = 'MEMORY_TRANSACTION_CONFLICT';
  return error;
}

function frozenReferenceError() {
  const error = new Error('This memory reference is no longer writable');
  error.name = 'FrozenMemoryReferenceError';
  error.code = 'FROZEN_MEMORY_REFERENCE';
  return error;
}

function activeMemoryContext() {
  const context = getActiveTransactionContext();
  if (context?.kind !== 'memory') return null;
  if (!isActiveTransactionContext(context)) throw inactiveTransactionError();
  return context;
}

/**
 * Retained collection/object/Map/Date references from before a transaction
 * point at this sealed graph. They remain readable but cannot mutate live,
 * draft, or discarded state.
 */
function freezeMemoryGraph(value, seen = new WeakSet()) {
  if (value === null || typeof value !== 'object') return;
  if (seen.has(value)) return;
  seen.add(value);

  if (value instanceof Map) {
    for (const [key, entry] of value.entries()) {
      freezeMemoryGraph(key, seen);
      freezeMemoryGraph(entry, seen);
    }
    for (const mutator of MAP_MUTATORS) {
      try {
        Object.defineProperty(value, mutator, {
          value: () => { throw frozenReferenceError(); },
          writable: false,
          configurable: false,
          enumerable: false
        });
      } catch {
        // The reference is already sealed or has a non-configurable override.
      }
    }
    try {
      Object.freeze(value);
    } catch {
      // Keep sealing remaining reachable values.
    }
    return;
  }

  if (value instanceof Date) {
    for (const mutator of DATE_MUTATORS) {
      try {
        Object.defineProperty(value, mutator, {
          value: () => { throw frozenReferenceError(); },
          writable: false,
          configurable: false,
          enumerable: false
        });
      } catch {
        // The Date is already sealed or has a non-configurable override.
      }
    }
    try {
      Object.freeze(value);
    } catch {
      // Keep sealing remaining reachable values.
    }
    return;
  }

  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor && Object.hasOwn(descriptor, 'value')) {
      freezeMemoryGraph(descriptor.value, seen);
    }
  }
  try {
    Object.freeze(value);
  } catch {
    // Keep sealing remaining reachable values.
  }
}

function resetMemoryStore() {
  const context = activeMemoryContext();
  const target = context ? context.store : liveStore;
  const fresh = createInitialCollections();
  for (const collection of MUTABLE_MEMORY_COLLECTIONS) {
    target[collection] = fresh[collection];
  }
}

const proxyTarget = {};

export const memoryStore = new Proxy(proxyTarget, {
  get(_target, property) {
    const context = activeMemoryContext();
    if (property === 'reset') return resetMemoryStore;
    if (typeof property === 'string' && mutableCollectionSet.has(property)) {
      return context ? context.store[property] : liveStore[property];
    }
    return undefined;
  },

  set(_target, property, value) {
    if (typeof property !== 'string' || !mutableCollectionSet.has(property)) {
      throw unsupportedOperationError(property);
    }
    const context = activeMemoryContext();
    const store = context ? context.store : liveStore;
    store[property] = value;
    return true;
  },

  deleteProperty(_target, property) {
    throw unsupportedOperationError(property);
  },

  defineProperty(_target, property) {
    throw unsupportedOperationError(property);
  },

  has(_target, property) {
    return property === 'reset'
      || (typeof property === 'string' && mutableCollectionSet.has(property));
  },

  ownKeys() {
    return [...MUTABLE_MEMORY_COLLECTIONS, 'reset'];
  },

  getOwnPropertyDescriptor(_target, property) {
    if (property === 'reset') {
      return {
        configurable: true,
        enumerable: true,
        writable: false,
        value: resetMemoryStore
      };
    }
    if (typeof property === 'string' && mutableCollectionSet.has(property)) {
      const context = activeMemoryContext();
      return {
        configurable: true,
        enumerable: true,
        writable: true,
        value: context ? context.store[property] : liveStore[property]
      };
    }
    return undefined;
  }
});

/**
 * Snapshots the current live state, seals references to it so pre-transaction
 * handles cannot mutate either live or draft state, and replaces the live
 * store with a fresh working copy for outside writers.
 */
export function beginMemoryTransaction() {
  const base = cloneCollections(liveStore);
  const workingLive = cloneCollections(base);
  const draft = cloneCollections(base);

  freezeMemoryGraph(liveStore);
  liveStore = workingLive;

  return { base, draft };
}

/**
 * Validates all changed collections, materializes detached copies of every
 * changed collection, then replaces the whole live state in one assignment.
 * Any validation or cloning failure leaves live state untouched.
 */
export function publishMemoryTransaction(base, draft) {
  const changedCollections = [];

  for (const collection of MUTABLE_MEMORY_COLLECTIONS) {
    if (isDeepStrictEqual(draft[collection], base[collection])) continue;
    if (!isDeepStrictEqual(liveStore[collection], base[collection])) {
      throw memoryConflictError(collection);
    }
    changedCollections.push(collection);
  }

  const pending = {};
  for (const collection of changedCollections) {
    pending[collection] = structuredClone(draft[collection]);
  }

  const nextLive = {};
  for (const collection of MUTABLE_MEMORY_COLLECTIONS) {
    nextLive[collection] = Object.hasOwn(pending, collection)
      ? pending[collection]
      : liveStore[collection];
  }

  // All fallible validation and cloning is complete. This single reference
  // swap is the publication step.
  liveStore = nextLive;
}

export function freezeMemoryDraft(draft) {
  freezeMemoryGraph(draft);
}
