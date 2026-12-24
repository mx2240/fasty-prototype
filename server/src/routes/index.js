import { Router } from 'express';
import { env } from '../config/env.js';
import healthRoutes from './healthRoutes.js';
import catalogRoutes from './catalogRoutes.js';
import authRoutes from './authRoutes.js';
import themeRoutes from './themeRoutes.js';
import orderRoutes from './orderRoutes.js';
import adminRoutes from './adminRoutes.js';
import warehouseRoutes from './warehouseRoutes.js';
import riderRoutes from './riderRoutes.js';

const router = Router();

router.use('/health', healthRoutes);
router.use('/catalog', catalogRoutes);
router.use('/auth', authRoutes);
router.use('/theme', themeRoutes);
router.use('/orders', orderRoutes);
router.use('/admin', adminRoutes);
router.use('/warehouse', warehouseRoutes);
router.use('/rider', riderRoutes);

export const apiRouter = router;
export const apiPrefix = env.apiPrefix;
