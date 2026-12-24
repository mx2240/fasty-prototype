import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { requireRole } from '../middleware/auth.js';
import { getTheme, updateTheme, updateThemeSchema } from '../controllers/themeController.js';

const router = Router();

router.get('/', getTheme);
router.put('/', requireRole('admin'), validate(updateThemeSchema), updateTheme);

export default router;
