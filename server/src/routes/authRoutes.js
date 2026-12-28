import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { requireAuth, requireDemoAccess } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { env } from '../config/env.js';
import {
  demoLogin,
  demoLoginSchema,
  demoLogout,
  getMe,
  listDemoUsers
  , register, registerSchema, login, loginSchema, logout
} from '../controllers/authController.js';
import { getDemoConfig } from '../controllers/authController.js';

const router = Router();

router.get('/demo-config', getDemoConfig);
router.get('/demo-users', requireDemoAccess, listDemoUsers);
router.post('/demo-login', rateLimit({ max: env.authRateLimitMax, keyPrefix: 'demo-login' }), requireDemoAccess, validate(demoLoginSchema), demoLogin);
router.post('/register', rateLimit({ max: env.authRateLimitMax, keyPrefix: 'customer-register' }), validate(registerSchema), register);
router.post('/login', rateLimit({ max: env.authRateLimitMax, keyPrefix: 'customer-login' }), validate(loginSchema), login);
router.get('/me', requireAuth, getMe);
router.post('/demo-logout', requireAuth, demoLogout);
router.post('/logout', requireAuth, logout);

export default router;
