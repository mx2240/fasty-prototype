import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

const buckets = new Map();

export function rateLimit({ max = env.apiRateLimitMax, windowMs = env.apiRateLimitWindowMs, keyPrefix = 'api' } = {}) {
  return (req, _res, next) => {
    const key = `${keyPrefix}:${req.ip || req.socket.remoteAddress || 'unknown'}`;
    const now = Date.now();
    const current = buckets.get(key);
    if (!current || now - current.startedAt >= windowMs) {
      buckets.set(key, { startedAt: now, count: 1 });
      return next();
    }
    current.count += 1;
    if (current.count > max) return next(new ApiError(429, 'Too many requests. Please try again shortly.'));
    return next();
  };
}
