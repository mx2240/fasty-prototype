import { asyncHandler } from '../utils/asyncHandler.js';
import { forbidden, unauthorized } from '../utils/ApiError.js';
import { sessionRepository } from '../repositories/sessionRepository.js';
import { userRepository } from '../repositories/userRepository.js';

/** Resolves a simulated demo session from the x-demo-token header. */
export const requireAuth = asyncHandler(async (req, _res, next) => {
  const token = req.header('x-demo-token');
  const userId = token ? sessionRepository.getUserId(token) : null;
  const user = userId ? await userRepository.findById(userId) : null;

  if (!user) return next(unauthorized('Please select a demo profile to continue'));

  req.demoUser = user;
  req.demoToken = token;
  return next();
});

export const requireRole = (...roles) => [
  requireAuth,
  (req, _res, next) =>
    roles.includes(req.demoUser.role)
      ? next()
      : next(forbidden(`This action requires one of: ${roles.join(', ')}`))
];
