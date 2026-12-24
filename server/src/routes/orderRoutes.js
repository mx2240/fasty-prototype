import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { requireRole } from '../middleware/auth.js';
import {
  createOrder,
  createOrderSchema,
  getCheckoutConfig,
  getOrder,
  orderParamsSchema,
  requestCancellation,
  cancelOrderSchema
} from '../controllers/orderController.js';

const router = Router();

router.get('/config', getCheckoutConfig);
router.post('/', validate(createOrderSchema), createOrder);
router.get('/:orderNumber', validate(orderParamsSchema), getOrder);
router.post('/:orderNumber/cancel', requireRole('customer'), validate(cancelOrderSchema), requestCancellation);

export default router;
