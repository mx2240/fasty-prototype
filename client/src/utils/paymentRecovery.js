import { STORAGE_KEYS } from '../config/storefront.js';

function storage() {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

export function paymentRecoveryKey(customerId) {
  return `${STORAGE_KEYS.paymentRecoveryPrefix}.${encodeURIComponent(customerId || 'anonymous')}`;
}

export function readPaymentRecovery(customerId) {
  const session = storage();
  if (!session || !customerId) return null;
  try {
    const parsed = JSON.parse(session.getItem(paymentRecoveryKey(customerId)) || 'null');
    if (!parsed || typeof parsed !== 'object' || parsed.customerId !== customerId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function storePaymentRecovery(customerId, recovery) {
  const session = storage();
  if (!session || !customerId || !recovery || typeof recovery !== 'object') return;
  try {
    session.setItem(paymentRecoveryKey(customerId), JSON.stringify({
      customerId,
      checkoutKey: typeof recovery.checkoutKey === 'string' ? recovery.checkoutKey : '',
      checkoutPayload: recovery.checkoutPayload && typeof recovery.checkoutPayload === 'object' && !Array.isArray(recovery.checkoutPayload)
        ? recovery.checkoutPayload
        : null,
      orderNumber: typeof recovery.orderNumber === 'string' ? recovery.orderNumber : '',
      paymentKey: typeof recovery.paymentKey === 'string' ? recovery.paymentKey : '',
      paymentOutcome: ['pending', 'success', 'failure'].includes(recovery.paymentOutcome)
        ? recovery.paymentOutcome
        : '',
      paymentUncertain: recovery.paymentUncertain === true,
      stateVersion: Number.isInteger(recovery.stateVersion) ? recovery.stateVersion : null,
      phase: typeof recovery.phase === 'string' ? recovery.phase : 'checkout'
    }));
  } catch {
    // Session storage is optional; in-memory keys remain usable.
  }
}

export function updatePaymentRecovery(customerId, patch) {
  const current = readPaymentRecovery(customerId);
  if (!current) return;
  storePaymentRecovery(customerId, { ...current, ...patch });
}

export function clearPaymentRecovery(customerId) {
  const session = storage();
  if (!session || !customerId) return;
  try {
    session.removeItem(paymentRecoveryKey(customerId));
  } catch {
    // Session storage is optional.
  }
}

export function clearCheckoutRecovery(customerId, setCheckoutIdempotencyKey) {
  clearPaymentRecovery(customerId);
  setCheckoutIdempotencyKey('');
}

export function selectCheckoutAttempt({
  checkoutIdempotencyKey,
  recovery,
  payload,
  createKey = createRecoveryCheckoutKey
}) {
  const replayingCheckout = !recovery?.orderNumber && Boolean(recovery?.checkoutPayload);
  return {
    key: recovery?.checkoutKey || checkoutIdempotencyKey || createKey(),
    payload: replayingCheckout ? recovery.checkoutPayload : payload
  };
}

export function createRecoveryCheckoutKey() {
  const randomPart = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().replaceAll('-', '')
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `checkout-${randomPart}`.replace(/[^A-Za-z0-9._~-]/g, '-').slice(0, 120);
}

export function createRecoveryPaymentKey(checkoutKey, operation = '') {
  const suffix = operation
    ? `-payment-${String(operation).replace(/[^A-Za-z0-9._~-]/g, '-')}`
    : '-payment';
  const prefix = String(checkoutKey || '').replace(/[^A-Za-z0-9._~-]/g, '-');
  return `${prefix.slice(0, Math.max(0, 120 - suffix.length))}${suffix}`;
}
