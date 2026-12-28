import { randomBytes, timingSafeEqual } from 'node:crypto';

export const QR_PREFIX = 'FASTY-BAG:';
export const generateQrReference = () => randomBytes(32).toString('base64url');
export const qrContent = (reference) => `${QR_PREFIX}${reference}`;
export const extractQrReference = (value) => {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return trimmed.startsWith(QR_PREFIX) ? trimmed.slice(QR_PREFIX.length) : trimmed;
};
export const qrReferencesMatch = (expected, submitted) => {
  const left = Buffer.from(extractQrReference(expected));
  const right = Buffer.from(extractQrReference(submitted));
  return left.length > 0 && left.length === right.length && timingSafeEqual(left, right);
};
