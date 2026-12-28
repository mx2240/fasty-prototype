import { catalogRepository } from '../repositories/catalogRepository.js';
import { inventoryRepository } from '../repositories/inventoryRepository.js';
import { warehouseRepository } from '../repositories/warehouseRepository.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { badRequest, notFound } from '../utils/ApiError.js';

export const getOverview = asyncHandler(async (_req, res) => {
  const orders = await warehouseRepository.listOrders();
  const inventory = await inventoryRepository.list();
  const activities = await warehouseRepository.listActivity({ limit: 10 });
  const count = (stage) => orders.filter((order) => order.warehouse.stage === stage).length;
  sendSuccess(res, {
    data: {
      incoming: orders.filter((order) => order.status === 'placed' && order.warehouse.stage === 'new'),
      counts: {
        incoming: count('new'),
        picking: count('picking'),
        packing: count('picked') + count('packing'),
        readyDispatch: count('ready_dispatch'),
        readyPickup: count('ready_pickup'),
        lowStock: inventory.filter((item) => item.status !== 'in_stock').length
      },
      lowStockProducts: inventory.filter((item) => item.status !== 'in_stock'),
      recentActivity: activities
    },
    meta: { prototype: true, note: 'Warehouse metrics use shared prototype orders and inventory.' }
  });
});

export const listOrders = asyncHandler(async (req, res) => {
  const orders = await warehouseRepository.listOrders(req.validated.query);
  sendSuccess(res, { data: orders, meta: { count: orders.length } });
});

export const getOrder = asyncHandler(async (req, res) => {
  const order = await warehouseRepository.getOrder(req.validated.params.orderNumber);
  if (!order) throw badRequest('Order not found');
  sendSuccess(res, { data: order });
});

export const claimOrder = asyncHandler(async (req, res) => sendSuccess(res, {
  data: await warehouseRepository.claim(req.validated.params.orderNumber, req.demoUser),
  message: 'Order claimed for picking'
}));

export const pickItem = asyncHandler(async (req, res) => sendSuccess(res, {
  data: await warehouseRepository.pickItem(req.validated.params.orderNumber, req.validated.params.productId, req.validated.body, req.demoUser)
}));

export const lookupBarcode = asyncHandler(async (req, res) => {
  const product = await catalogRepository.findByBarcode(req.validated.params.barcode);
  if (!product) throw notFound('No product found for this barcode');
  sendSuccess(res, {
    data: {
      id: product.id,
      name: product.name,
      barcode: product.barcode,
      sku: product.sku,
      unit: product.unit,
      shelfLocation: product.shelfLocation
    }
  });
});

export const scanBarcode = asyncHandler(async (req, res) => {
  const product = await catalogRepository.findByBarcode(req.validated.body.barcode);
  if (!product) throw notFound('No product found for this barcode');
  let expected = null;
  if (req.validated.body.orderNumber) {
    const order = await warehouseRepository.getOrder(req.validated.body.orderNumber);
    if (!order) throw badRequest('Order not found');
    expected = order.items.find((item) => item.productId === product.id) || null;
  }
  sendSuccess(res, {
    data: {
      product: { id: product.id, name: product.name, barcode: product.barcode, sku: product.sku, unit: product.unit },
      matchesExpectedItem: Boolean(expected),
      expectedQuantity: expected?.quantity ?? 0,
      pickedQuantity: expected?.pickedQuantity ?? 0,
      pickStatus: expected?.pickStatus ?? 'not_on_order'
    }
  });
});

export const finishPicking = asyncHandler(async (req, res) => sendSuccess(res, {
  data: await warehouseRepository.finishPicking(req.validated.params.orderNumber, req.demoUser),
  message: 'Picking completed'
}));

export const startPacking = asyncHandler(async (req, res) => sendSuccess(res, {
  data: await warehouseRepository.startPacking(req.validated.params.orderNumber, req.demoUser)
}));

export const createBag = asyncHandler(async (req, res) => sendSuccess(res, {
  data: await warehouseRepository.createBag(req.validated.params.orderNumber, req.demoUser),
  statusCode: 201
}));

export const assignBag = asyncHandler(async (req, res) => sendSuccess(res, {
  data: await warehouseRepository.assignBag(req.validated.params.orderNumber, req.validated.params.bagId, req.validated.body, req.demoUser)
}));

export const packBag = asyncHandler(async (req, res) => sendSuccess(res, {
  data: await warehouseRepository.packBag(req.validated.params.orderNumber, req.validated.params.bagId, req.demoUser)
}));

export const markReady = asyncHandler(async (req, res) => sendSuccess(res, {
  data: await warehouseRepository.ready(req.validated.params.orderNumber, req.demoUser)
}));

export const pickup = asyncHandler(async (req, res) => sendSuccess(res, {
  data: await warehouseRepository.pickup(
    req.validated.params.orderNumber,
    req.validated.body.verification ?? req.validated.body.pin,
    req.demoUser
  ),
  message: 'Customer pickup verified'
}));

export const handover = asyncHandler(async (req, res) => sendSuccess(res, {
  data: await warehouseRepository.handover(req.validated.params.orderNumber, req.demoUser)
}));

export const verifyQr = asyncHandler(async (req, res) => sendSuccess(res, {
  data: await warehouseRepository.verifyQr(req.validated.body.reference, req.validated.body.orderNumber, req.demoUser),
  message: 'QR code verified for the expected order'
}));

export const inventory = asyncHandler(async (req, res) => sendSuccess(res, {
  data: await inventoryRepository.list(req.validated.query)
}));

export const adjustInventory = asyncHandler(async (req, res) => {
  const data = await inventoryRepository.adjust(req.validated.params.productId, req.validated.body);
  await warehouseRepository.activity({
    productId: req.validated.params.productId,
    type: 'stock_adjusted',
    message: `${req.demoUser.name} adjusted stock by ${req.validated.body.quantity}`,
    user: req.demoUser
  });
  return sendSuccess(res, { data });
});

export const movements = asyncHandler(async (req, res) => sendSuccess(res, {
  data: await inventoryRepository.movementsFor(req.validated.params.productId)
}));

export const activity = asyncHandler(async (req, res) => sendSuccess(res, {
  data: await warehouseRepository.listActivity(req.validated.query)
}));
