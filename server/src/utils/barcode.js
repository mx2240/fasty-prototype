import { createHash } from 'node:crypto';

export const BARCODE_PATTERN = /^\d{8,14}$/;

export function normalizeBarcode(value) {
  if (typeof value !== 'string') return '';
  return value.trim();
}

export function isValidBarcode(value) {
  return BARCODE_PATTERN.test(normalizeBarcode(value));
}

/**
 * Generates a customer-facing numeric code. It is deliberately independent of
 * MongoDB ObjectIds so database internals never become labels or scan values.
 */
export function barcodeFromSeed(seed, used = new Set()) {
  const base = String(seed || 'product');
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const digest = createHash('sha256').update(`${base}:${attempt}`).digest('hex');
    const digits = BigInt(`0x${digest.slice(0, 14)}`) % 100000000n;
    const body = `890${String(digits).padStart(8, '0')}`;
    const checksum = body.split('').reduce((sum, digit, index) =>
      sum + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
    const candidate = `${body}${(10 - (checksum % 10)) % 10}`;
    if (!used.has(candidate)) return candidate;
  }
  throw new Error('Could not generate a unique product barcode');
}
