import { asyncHandler } from '../utils/asyncHandler.js';
import { forbidden, unauthorized } from '../utils/ApiError.js';
import { sessionRepository } from '../repositories/sessionRepository.js';
import { userRepository } from '../repositories/userRepository.js';
import { env } from '../config/env.js';
import { timingSafeEqual } from 'node:crypto';

/** Resolves a simulated demo session from the x-demo-token header. */
export const requireAuth = asyncHandler(async (req, _res, next) => {
  const token = req.header('x-auth-token') || req.header('x-demo-token');
  const userId = token ? sessionRepository.getUserId(token) : null;
  const user = userId ? await userRepository.findById(userId) : null;

  if (!user) return next(unauthorized('Authentication is required'));

  req.demoUser = user;
  req.user = user;
  req.demoToken = token;
  req.authToken = token;
  return next();
});

export const optionalAuth = asyncHandler(async (req, _res, next) => {
  const token = req.header('x-auth-token') || req.header('x-demo-token');
  if (!token) return next();
  const userId = sessionRepository.getUserId(token);
  const user = userId ? await userRepository.findById(userId) : null;
  if (!user) return next(unauthorized('Your demo session is invalid or expired'));
  req.demoUser = user;
  req.user = user;
  req.demoToken = token;
  req.authToken = token;
  return next();
});

export const requireDemoAccess = asyncHandler(async (req, _res, next) => {
  if (!env.demoAuthEnabled) return next(unauthorized('Demo authentication is disabled on this environment'));
  if (env.demoAccessKey) {
    const supplied = Buffer.from(req.header('x-demo-access-key') || '');
    const expected = Buffer.from(env.demoAccessKey);
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      return next(unauthorized('A valid demonstration access key is required'));
    }
  }
  return next();
});

export const requireRole = (...roles) => [
  requireAuth,
  (req, _res, next) =>
    roles.includes(req.demoUser.role)
      ? next()
      : next(forbidden(`This action requires one of: ${roles.join(', ')}`))
];
