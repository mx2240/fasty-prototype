import {
  DEFAULT_DELIVERY_AREA,
  FALLBACK_DELIVERY_FEE_GHS,
  SAMPLE_DELIVERY_AREAS
} from '../config/storefront.js';

/**
 * Local fallback mirror of the prototype checkout contract. The API remains
 * authoritative; these values are only displayed while loading or when the
 * configuration endpoint is unavailable. Every payment option is simulated.
 */
export const FALLBACK_PAYMENT_METHODS = [
  {
    id: 'momo_mtn_simulated',
    label: 'MTN MoMo (Simulated)',
    description: 'Demo prompt only — no mobile money request is sent.'
  },
  {
    id: 'momo_telecel_simulated',
    label: 'Telecel Cash (Simulated)',
    description: 'Demo prompt only — no mobile money request is sent.'
  },
  {
    id: 'card_simulated',
    label: 'Card (Simulated)',
    description: 'No card number or PIN is collected.'
  },
  {
    id: 'cash_on_delivery_simulated',
    label: 'Cash on Delivery (Simulated)',
    description: 'Marked as simulated pending for the demo.'
  }
];

export const FALLBACK_CHECKOUT_CONFIG = Object.freeze({
  currency: 'GHS',
  deliveryFeeGhs: FALLBACK_DELIVERY_FEE_GHS,
  pickupFeeGhs: 0,
  prototypeNotice:
    'Prototype checkout: fictional sample data only. No real payment is processed and no real customer information should be entered.',
  sampleDeliveryAreas: SAMPLE_DELIVERY_AREAS,
  paymentMethods: FALLBACK_PAYMENT_METHODS
});

const normalizePaymentMethods = (methods) => {
  if (!Array.isArray(methods)) return FALLBACK_PAYMENT_METHODS;
  const normalized = methods
    .filter((method) => method && typeof method.id === 'string' && method.id.trim())
    .map((method) => ({
      ...method,
      id: method.id.trim(),
      label: typeof method.label === 'string' && method.label.trim() ? method.label : method.id,
      description:
        typeof method.description === 'string' && method.description.trim() ? method.description : ''
    }));
  return normalized.length > 0 ? normalized : FALLBACK_PAYMENT_METHODS;
};

const normalizeDeliveryAreas = (areas) => {
  if (!Array.isArray(areas)) return SAMPLE_DELIVERY_AREAS;
  const normalized = areas.filter((area) => typeof area === 'string' && area.trim());
  return normalized.length > 0 ? normalized : SAMPLE_DELIVERY_AREAS;
};

export function normalizeCheckoutConfig(data) {
  const source = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  return {
    ...FALLBACK_CHECKOUT_CONFIG,
    ...source,
    prototypeNotice:
      typeof source.prototypeNotice === 'string' && source.prototypeNotice.trim()
        ? source.prototypeNotice
        : FALLBACK_CHECKOUT_CONFIG.prototypeNotice,
    sampleDeliveryAreas: normalizeDeliveryAreas(source.sampleDeliveryAreas),
    paymentMethods: normalizePaymentMethods(source.paymentMethods)
  };
}

/**
 * Resolves checkout configuration without ever rejecting. The caller can always
 * clear its loading flag in `finally`, and fallback demo options stay available
 * when the configuration endpoint fails or is cancelled.
 */
export async function loadCheckoutConfig(request, { timeoutMs = 10000, signal } = {}) {
  let timeoutId;
  try {
    const requestPromise = Promise.resolve().then(() => request({ signal }));
    const timeoutPromise = new Promise((_, reject) => {
      timeoutId = setTimeout(() => {
        const error = new Error('Checkout configuration request timed out.');
        error.name = 'TimeoutError';
        reject(error);
      }, timeoutMs);
    });
    const payload = await Promise.race([requestPromise, timeoutPromise]);
    const data = payload?.data;
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return {
        config: normalizeCheckoutConfig(null),
        isLoadingFallback: true,
        error: 'Payment configuration is unavailable — demo payment options are shown instead.'
      };
    }
    const hasPaymentMethods =
      Array.isArray(data.paymentMethods) &&
      data.paymentMethods.some((method) => method && typeof method.id === 'string' && method.id.trim());
    return {
      config: normalizeCheckoutConfig(data),
      isLoadingFallback: !hasPaymentMethods,
      error: hasPaymentMethods
        ? null
        : 'Payment configuration is unavailable — demo payment options are shown instead.'
    };
  } catch (err) {
    if (err?.name === 'AbortError') {
      return {
        config: normalizeCheckoutConfig(null),
        isLoadingFallback: true,
        error: null
      };
    }
    return {
      config: normalizeCheckoutConfig(null),
      isLoadingFallback: true,
      error:
        (typeof err?.message === 'string' && err.message.trim()
          ? err.message
          : 'Checkout configuration could not be loaded.') +
        ' — demo payment options are shown instead.'
    };
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

export function createInitialCheckoutForm({ demoUser, deliveryArea } = {}) {
  const name = typeof demoUser?.name === 'string' ? demoUser.name.split(' (')[0] : '';
  const phone = typeof demoUser?.phone === 'string' ? demoUser.phone : '';
  return {
    customerName: name,
    customerPhone: phone,
    fulfilmentMethod: 'delivery',
    deliveryArea: deliveryArea || DEFAULT_DELIVERY_AREA,
    deliveryAddress: '',
    notes: '',
    paymentMethod: FALLBACK_PAYMENT_METHODS[0].id
  };
}

/** Updates one field while preserving all other customer and delivery values. */
export function updateCheckoutField(form, field, value) {
  return { ...form, [field]: value };
}

/**
 * Accepts Ghanaian local formats (e.g. 024 123 4567), international numbers
 * (e.g. +233 24 123 4567, +44 20 7946 0958) and the prototype sample number
 * 000-000-0000. Rejects letters, unsupported symbols and implausible digit counts.
 */
export function validatePhoneNumber(value) {
  const phone = String(value ?? '').trim();
  if (!phone) {
    return 'Enter a sample phone number using digits, spaces, +, - or parentheses.';
  }
  if (!/^[0-9+\s()-]+$/.test(phone)) {
    return 'Enter a sample phone number using digits, spaces, +, - or parentheses.';
  }
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    return 'Enter a valid phone number with 7 to 15 digits. Local Ghanaian and international formats are accepted.';
  }
  return '';
}

export function validateCheckoutForm({ form, lines, paymentMethods = FALLBACK_PAYMENT_METHODS } = {}) {
  const nextErrors = {};
  const values = form || {};

  if (String(values.customerName ?? '').trim().length < 2) {
    nextErrors.customerName = 'Enter a fictional customer name (at least 2 characters).';
  }

  const phoneError = validatePhoneNumber(values.customerPhone);
  if (phoneError) nextErrors.customerPhone = phoneError;

  if (values.fulfilmentMethod === 'delivery') {
    if (!String(values.deliveryArea ?? '').trim()) {
      nextErrors.deliveryArea = 'Select a sample delivery area.';
    }
    if (String(values.deliveryAddress ?? '').trim().length < 5) {
      nextErrors.deliveryAddress = 'Enter a sample delivery address (at least 5 characters).';
    }
  }

  const methodIds = Array.isArray(paymentMethods)
    ? paymentMethods.map((method) => method?.id).filter(Boolean)
    : [];
  if (!values.paymentMethod) {
    nextErrors.paymentMethod = 'Choose a simulated payment option.';
  } else if (methodIds.length === 0) {
    nextErrors.paymentMethod = 'Payment options are unavailable.';
  } else if (!methodIds.includes(values.paymentMethod)) {
    nextErrors.paymentMethod = 'Choose an available simulated payment option.';
  }

  if (!Array.isArray(lines) || lines.length === 0) {
    nextErrors.items = 'Your basket is empty.';
  }

  return nextErrors;
}
