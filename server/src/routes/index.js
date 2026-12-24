import { Router } from 'express';
import { env } from '../config/env.js';
import healthRoutes from './healthRoutes.js';
import catalogRoutes from './catalogRoutes.js';
import authRoutes from './authRoutes.js';
import themeRoutes from './themeRoutes.js';
import orderRoutes from './orderRoutes.js';

const router = Router();

router.use('/health', healthRoutes);
router.use('/catalog', catalogRoutes);
router.use('/auth', authRoutes);
router.use('/theme', themeRoutes);
router.use('/orders', orderRoutes);

export const apiRouter = router;
export const apiPrefix = env.apiPrefix;
