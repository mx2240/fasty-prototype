import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { requireRole, optionalAuth, requireAuth } from '../middleware/auth.js';
import {
  createOrder,
  createOrderSchema,
  createPrepaidOrder,
  createPrepaidOrderSchema,
  getCheckoutConfig,
  getOrder,
  orderParamsSchema,
  requestCancellation,
  cancelOrderSchema,
  validatePromo,
  validatePromoSchema,
  listMyOrders,
  attemptPayment,
  paymentAttemptSchema,
  getPaymentStatus
} from '../controllers/orderController.js';

const router = Router();

router.get('/config', getCheckoutConfig);
router.post('/promo/validate', validate(validatePromoSchema), validatePromo);
router.post('/prepaid', requireRole('customer'), validate(createPrepaidOrderSchema), createPrepaidOrder);
router.post('/', optionalAuth, validate(createOrderSchema), createOrder);
router.get('/me', requireRole('customer'), listMyOrders);
router.get('/:orderNumber', optionalAuth, validate(orderParamsSchema), getOrder);
router.post('/:orderNumber/cancel', requireRole('customer'), validate(cancelOrderSchema), requestCancellation);
router.get('/:orderNumber/payment', requireAuth, validate(orderParamsSchema), getPaymentStatus);
router.post('/:orderNumber/payment', requireRole('customer'), validate(paymentAttemptSchema), attemptPayment);

export default router;
