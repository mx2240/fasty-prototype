import { Router } from 'express';
import { requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { getDashboard } from '../controllers/adminController.js';
import {
  listAdminProducts,
  createAdminProduct,
  getAdminProduct,
  updateAdminProduct,
  toggleAdminProduct
} from '../controllers/adminProductController.js';
import {
  listInventory,
  getInventory,
  listInventoryMovements,
  adjustInventory
} from '../controllers/adminInventoryController.js';
import { listAdminOrders, getAdminOrder, updateAdminOrderStatus } from '../controllers/adminOrderController.js';
import {
  listPromotions,
  getPromotion,
  createPromotion,
  updatePromotion,
  togglePromotion
} from '../controllers/adminPromotionController.js';
import {
  listBanners,
  getBanner,
  createBanner,
  updateBanner,
  toggleBanner
} from '../controllers/adminBannerController.js';
import { listUsers, getUser, updateUser } from '../controllers/adminUserController.js';
import { getSettings, updateSettings, getHero, updateHero } from '../controllers/adminSettingController.js';
import * as schemas from '../schemas/adminSchemas.js';
import * as deliveryController from '../controllers/adminDeliveryController.js';
import * as deliverySchemas from '../schemas/adminDeliverySchemas.js';
import * as cancellationController from '../controllers/cancellationController.js';
import * as cancellationSchemas from '../schemas/cancellationSchemas.js';

const router = Router();

router.use(requireRole('admin'));

router.get('/dashboard', getDashboard);

router.get('/products', validate(schemas.productListQuerySchema), listAdminProducts);
router.post('/products', validate(schemas.productCreateSchema), createAdminProduct);
router.get('/products/:id', validate(schemas.productIdParamSchema), getAdminProduct);
router.patch('/products/:id', validate(schemas.productIdPatchSchema), updateAdminProduct);
router.post('/products/:id/toggle', validate(schemas.productIdParamSchema), toggleAdminProduct);

router.get('/inventory', validate(schemas.inventoryListQuerySchema), listInventory);
router.get('/inventory/:productId', validate(schemas.inventoryProductIdParamSchema), getInventory);
router.get('/inventory/:productId/movements', validate(schemas.inventoryProductIdParamSchema), listInventoryMovements);
router.post('/inventory/:productId/adjust', validate(schemas.inventoryAdjustRouteSchema), adjustInventory);

router.get('/orders', validate(schemas.orderListQuerySchema), listAdminOrders);
router.get('/orders/:orderNumber', validate(schemas.orderNumberParamSchema), getAdminOrder);
router.patch('/orders/:orderNumber', validate(schemas.orderStatusPatchRouteSchema), updateAdminOrderStatus);

router.get('/promotions', listPromotions);
router.post('/promotions', validate(schemas.promotionCreateSchema), createPromotion);
router.get('/promotions/:id', validate(schemas.promotionIdParamSchema), getPromotion);
router.patch('/promotions/:id', validate(schemas.promotionIdPatchSchema), updatePromotion);
router.post('/promotions/:id/toggle', validate(schemas.promotionIdParamSchema), togglePromotion);

router.get('/banners', listBanners);
router.post('/banners', validate(schemas.bannerCreateSchema), createBanner);
router.get('/banners/:id', validate(schemas.bannerIdParamSchema), getBanner);
router.patch('/banners/:id', validate(schemas.bannerIdPatchSchema), updateBanner);
router.post('/banners/:id/toggle', validate(schemas.bannerIdParamSchema), toggleBanner);

router.get('/users', validate(schemas.userListQuerySchema), listUsers);
router.get('/users/:id', validate(schemas.userIdParamSchema), getUser);
router.patch('/users/:id', validate(schemas.userIdPatchSchema), updateUser);

router.get('/settings', getSettings);
router.patch('/settings', validate(schemas.storeSettingsUpdateSchema), updateSettings);
router.get('/hero', getHero);
router.patch('/hero', validate(schemas.heroUpdateSchema), updateHero);
router.get('/cancellations', cancellationController.listRequests);
router.post('/orders/:orderNumber/cancellation', validate(cancellationSchemas.cancellationDecision), cancellationController.decide);

router.get('/deliveries/issues', deliveryController.listIssues);
router.get('/deliveries', validate(deliverySchemas.deliveryQuery), deliveryController.listDeliveries);
router.post('/deliveries/:orderNumber/assign', validate(deliverySchemas.assign), deliveryController.assignRider);

export default router;
