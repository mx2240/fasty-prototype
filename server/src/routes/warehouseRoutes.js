import { Router } from 'express';
import { requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import * as c from '../controllers/warehouseController.js';
import * as s from '../schemas/warehouseSchemas.js';

const router = Router();
router.use(requireRole('warehouse', 'admin'));

router.get('/overview', c.getOverview);
router.get('/orders', validate(s.queueQuery), c.listOrders);
router.get('/orders/:orderNumber', validate(s.orderParam), c.getOrder);
router.get('/barcodes/:barcode', validate(s.barcodeLookup), c.lookupBarcode);
router.post('/scan', validate(s.barcodeScan), c.scanBarcode);
router.post('/orders/:orderNumber/claim', validate(s.claimParam), c.claimOrder);
router.post('/orders/:orderNumber/pick/:productId', validate(s.pickParam), c.pickItem);
router.post('/orders/:orderNumber/finish-picking', validate(s.claimParam), c.finishPicking);
router.post('/orders/:orderNumber/start-packing', validate(s.claimParam), c.startPacking);
router.post('/orders/:orderNumber/bags', validate(s.claimParam), c.createBag);
router.post('/orders/:orderNumber/bags/:bagId/items', validate(s.assignBag), c.assignBag);
router.post('/orders/:orderNumber/bags/:bagId/pack', validate(s.bagParam), c.packBag);
router.post('/orders/:orderNumber/ready', validate(s.claimParam), c.markReady);
router.post('/orders/:orderNumber/pickup', validate(s.pickup), c.pickup);
router.post('/orders/:orderNumber/handover', validate(s.claimParam), c.handover);
router.post('/qr/verify', validate(s.qrVerification), c.verifyQr);
router.get('/inventory', validate(s.inventoryQuery), c.inventory);
router.post('/inventory/:productId/adjust', validate(s.adjustInventory), c.adjustInventory);
router.get('/inventory/:productId/movements', validate(s.movements), c.movements);
router.get('/activity', validate(s.activityQuery), c.activity);

export default router;
