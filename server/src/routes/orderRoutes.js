import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import {
  createOrder,
  createOrderSchema,
  getCheckoutConfig,
  getOrder,
  orderParamsSchema
} from '../controllers/orderController.js';

const router = Router();

router.get('/config', getCheckoutConfig);
router.post('/', validate(createOrderSchema), createOrder);
router.get('/:orderNumber', validate(orderParamsSchema), getOrder);

export default router;
