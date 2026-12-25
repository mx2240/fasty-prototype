import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { getCategories, getProductById, getProducts, getStorefrontBanners, getStorefrontHero, getStorefrontPromotions } from '../controllers/catalogController.js';

const router = Router();

const listQuerySchema = z.object({
  query: z.object({
    category: z.string().trim().min(1).max(80).optional(),
    search: z.string().trim().min(1).max(100).optional()
  })
});

const productParamsSchema = z.object({
  params: z.object({ id: z.string().trim().min(1).max(120) })
});

router.get('/', validate(listQuerySchema), getProducts);
router.get('/categories', getCategories);
router.get('/promotions', getStorefrontPromotions);
router.get('/banners', getStorefrontBanners);
router.get('/hero', getStorefrontHero);
router.get('/:id', validate(productParamsSchema), getProductById);

export default router;
