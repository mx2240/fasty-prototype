import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { requireAuth } from '../middleware/auth.js';
import {
  demoLogin,
  demoLoginSchema,
  demoLogout,
  getMe,
  listDemoUsers
} from '../controllers/authController.js';

const router = Router();

router.get('/demo-users', listDemoUsers);
router.post('/demo-login', validate(demoLoginSchema), demoLogin);
router.get('/me', requireAuth, getMe);
router.post('/demo-logout', requireAuth, demoLogout);

export default router;
