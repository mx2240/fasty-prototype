import { Router } from 'express';
import { requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import * as c from '../controllers/riderController.js';
import * as s from '../schemas/riderSchemas.js';

const router = Router();
router.use(requireRole('rider'));
router.get('/overview', c.overview);
router.get('/available-orders', c.listAvailableOrders);
router.post('/available-orders/:orderNumber/claim', validate(s.claim), c.claimOrder);
router.get('/deliveries', validate(s.assignedQuery), c.listDeliveries);
router.get('/deliveries/:orderNumber', validate(s.orderParam), c.getDelivery);
router.post('/deliveries/:orderNumber/collect', validate(s.collect), c.collect);
router.post('/deliveries/:orderNumber/verify-qr', validate(s.qrVerification), c.verifyQr);
router.post('/deliveries/:orderNumber/deliver', validate(s.deliver), c.deliver);
router.post('/deliveries/:orderNumber/issue', validate(s.issue), c.issue);
router.get('/activity', c.activity);
export default router;
