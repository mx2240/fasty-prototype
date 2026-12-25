import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { requireRole, optionalAuth } from '../middleware/auth.js';
import {
  createOrder,
  createOrderSchema,
  getCheckoutConfig,
  getOrder,
  orderParamsSchema,
  requestCancellation,
  cancelOrderSchema,
  validatePromo,
  validatePromoSchema
} from '../controllers/orderController.js';

const router = Router();

router.get('/config', getCheckoutConfig);
router.post('/promo/validate', validate(validatePromoSchema), validatePromo);
router.post('/', validate(createOrderSchema), createOrder);
router.get('/:orderNumber', optionalAuth, validate(orderParamsSchema), getOrder);
router.post('/:orderNumber/cancel', requireRole('customer'), validate(cancelOrderSchema), requestCancellation);

export default router;
