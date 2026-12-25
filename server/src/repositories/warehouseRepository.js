import { env } from '../config/env.js';
import { Order } from '../models/Order.js';
import { WarehouseActivity } from '../models/WarehouseActivity.js';
import { memoryStore } from './memoryStore.js';
import { inventoryRepository } from './inventoryRepository.js';
import { badRequest, conflict, notFound } from '../utils/ApiError.js';

const now = () => new Date().toISOString();
const normalize = (doc) => {
  if (!doc) return null;
  const source = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const order = { ...source, id: String(source._id ?? source.id ?? source.orderNumber) };
  order.warehouse = {
    stage: 'new',
    claimedBy: '',
    ...(order.warehouse || {})
  };
  order.items = (order.items || []).map((item) => ({
    ...item,
    pickedQuantity: Number(item.pickedQuantity || 0),
    pickStatus: item.pickStatus || 'pending',
    issueType: item.issueType || '',
    issueNote: item.issueNote || ''
  }));
  return order;
};

const stageLabel = (stage) => ({
  new: 'Incoming',
  picking: 'Picking',
  picked: 'Picked',
  packing: 'Packing',
  packed: 'Packed',
  ready_dispatch: 'Ready for dispatch',
  ready_pickup: 'Ready for pickup',
  collected: 'Collected'
}[stage] || stage);
const rejectCancelled = (order) => {
  if (order.status === 'cancelled') throw badRequest('Cancelled orders cannot be processed');
};
const applyPatch = (record, patch) => {
  const next = { ...record };
  for (const [key, value] of Object.entries(patch)) {
    if (!key.includes('.')) {
      next[key] = value;
      continue;
    }
    const parts = key.split('.');
    let target = next;
    parts.slice(0, -1).forEach((part) => {
      target[part] = { ...(target[part] || {}) };
      target = target[part];
    });
    target[parts.at(-1)] = value;
  }
  return next;
};

export const warehouseRepository = {
  async listOrders({ queue = 'all', search = '' } = {}) {
    const records = env.dbMode === 'mongodb'
      ? await Order.find().sort({ createdAt: -1 }).lean()
      : memoryStore.orders;
    const term = search.trim().toLowerCase();
    return records.map(normalize).filter((order) => {
      const stage = order.warehouse.stage;
      const matchesQueue = queue === 'all'
        || (queue === 'incoming' && stage === 'new' && ['placed', 'confirmed'].includes(order.status))
        || (queue === 'picking' && stage === 'picking')
        || (queue === 'packing' && (stage === 'picked' || stage === 'packing'))
        || (queue === 'dispatch' && stage === 'ready_dispatch')
        || (queue === 'pickup' && stage === 'ready_pickup');
      const matchesSearch = !term || `${order.orderNumber} ${order.customerName}`.toLowerCase().includes(term);
      return matchesQueue && matchesSearch;
    });
  },

  async getOrder(orderNumber) {
    const record = env.dbMode === 'mongodb'
      ? await Order.findOne({ orderNumber }).lean()
      : memoryStore.orders.find((order) => order.orderNumber === orderNumber);
    return normalize(record);
  },

  async save(orderNumber, patch) {
    if (env.dbMode === 'mongodb') {
      return normalize(await Order.findOneAndUpdate({ orderNumber }, { $set: patch }, { new: true, runValidators: true }).lean());
    }
    const index = memoryStore.orders.findIndex((order) => order.orderNumber === orderNumber);
    if (index < 0) return null;
    memoryStore.orders[index] = { ...applyPatch(memoryStore.orders[index], patch), updatedAt: now() };
    return normalize(memoryStore.orders[index]);
  },

  async activity({ orderNumber = '', productId = '', type, message, user }) {
    const record = { orderNumber, productId, type, message, userId: user.id, userName: user.name, createdAt: now(), metadata: {} };
    if (env.dbMode === 'mongodb') return (await WarehouseActivity.create(record)).toObject();
    const activity = { ...record, id: `wha-${Date.now()}-${Math.random().toString(16).slice(2)}` };
    memoryStore.warehouseActivities.unshift(activity);
    return activity;
  },

  async listActivity({ orderNumber, limit = 100 } = {}) {
    if (env.dbMode === 'mongodb') {
      const filter = orderNumber ? { orderNumber } : {};
      return WarehouseActivity.find(filter).sort({ createdAt: -1 }).limit(limit).lean();
    }
    return memoryStore.warehouseActivities
      .filter((item) => !orderNumber || item.orderNumber === orderNumber)
      .slice(0, limit);
  },

  async claim(orderNumber, user) {
    const order = await this.getOrder(orderNumber);
    if (!order) throw notFound('Order not found');
    rejectCancelled(order);
    if (order.warehouse.claimedBy) throw conflict('This order has already been claimed');
    if (!['placed', 'confirmed'].includes(order.status) || order.warehouse.stage !== 'new') {
      throw badRequest('Only placed or confirmed incoming orders can be claimed');
    }
    const patch = {
      'warehouse.stage': 'picking',
      'warehouse.claimedBy': user.id,
      'warehouse.claimedAt': new Date()
    };
    const updated = await this.save(orderNumber, patch);
    await this.activity({ orderNumber, type: 'order_claimed', message: `${user.name} claimed the order`, user });
    await this.activity({ orderNumber, type: 'picking_started', message: 'Picking started', user });
    return updated;
  },

  async pickItem(orderNumber, productId, input, user) {
    const order = await this.getOrder(orderNumber);
    if (!order) throw notFound('Order not found');
    rejectCancelled(order);
    if (order.warehouse.stage !== 'picking' || order.warehouse.claimedBy !== user.id) {
      throw badRequest('This order is not assigned to you for picking');
    }
    const index = order.items.findIndex((item) => item.productId === productId);
    if (index < 0) throw notFound('Product is not on this order');
    const item = order.items[index];
    const issueType = input.issueType || '';
    const quantity = Number(input.quantity ?? item.quantity);
    if (!issueType && (!Number.isInteger(quantity) || quantity < 0 || quantity > item.quantity)) {
      throw badRequest(`Picked quantity must be between 0 and ${item.quantity}`);
    }
    if (issueType && !['unavailable', 'damaged', 'short'].includes(issueType)) {
      throw badRequest('Invalid item issue type');
    }
    const updatedItems = order.items.map((line, lineIndex) => lineIndex === index ? {
      ...line,
      pickedQuantity: issueType === 'unavailable' ? 0 : quantity,
      pickStatus: issueType ? 'issue' : 'picked',
      issueType,
      issueNote: input.note || '',
      pickedAt: new Date(),
      pickedBy: user.id
    } : line);
    const updated = await this.save(orderNumber, { items: updatedItems });
    await this.activity({
      orderNumber,
      productId,
      type: issueType ? `item_${issueType}` : 'item_picked',
      message: issueType
        ? `${user.name} reported ${issueType} for ${item.name}`
        : `${user.name} picked ${quantity} ${item.unit} of ${item.name}`,
      user
    });
    return updated;
  },

  async finishPicking(orderNumber, user) {
    const order = await this.getOrder(orderNumber);
    if (!order) throw notFound('Order not found');
    rejectCancelled(order);
    if (order.warehouse.claimedBy !== user.id || order.warehouse.stage !== 'picking') {
      throw badRequest('This order is not assigned to you for picking');
    }
    if (order.items.some((item) => item.pickStatus === 'pending')) {
      throw badRequest('Complete or report every item before finishing picking');
    }
    const updated = await this.save(orderNumber, {
      'warehouse.stage': 'picked',
      'warehouse.pickingCompletedAt': new Date()
    });
    await this.activity({ orderNumber, type: 'picking_completed', message: `${user.name} completed picking`, user });
    return updated;
  },

  async startPacking(orderNumber, user) {
    const order = await this.getOrder(orderNumber);
    if (!order) throw notFound('Order not found');
    rejectCancelled(order);
    if (!['picked', 'packing'].includes(order.warehouse.stage)) throw badRequest('Order is not ready for packing');
    if (order.warehouse.claimedBy !== user.id) throw badRequest('Only the assigned warehouse user can pack this order');
    const updated = await this.save(orderNumber, {
      'warehouse.stage': 'packing',
      status: 'packing',
      'warehouse.packingStartedAt': order.warehouse.packingStartedAt || new Date()
    });
    await this.activity({ orderNumber, type: 'packing_started', message: `${user.name} started packing`, user });
    return updated;
  },

  async createBag(orderNumber, user) {
    const order = await this.getOrder(orderNumber);
    if (!order) throw notFound('Order not found');
    rejectCancelled(order);
    if (!['picked', 'packing'].includes(order.warehouse.stage) || order.warehouse.claimedBy !== user.id) {
      throw badRequest('Order is not in the packing queue');
    }
    const bags = order.warehouse.bags || [];
    const sequence = bags.length + 1;
    const bag = { bagId: `BAG-${orderNumber}-${String(sequence).padStart(2, '0')}`, sequence, status: 'open', items: [] };
    const updated = await this.save(orderNumber, { 'warehouse.stage': 'packing', 'warehouse.bags': [...bags, bag] });
    await this.activity({ orderNumber, type: 'bag_created', message: `${user.name} created bag ${bag.bagId}`, user });
    return updated;
  },

  async assignBag(orderNumber, bagId, input, user) {
    const order = await this.getOrder(orderNumber);
    if (!order) throw notFound('Order not found');
    rejectCancelled(order);
    if (order.warehouse.stage !== 'packing' || order.warehouse.claimedBy !== user.id) throw badRequest('Order is not being packed by you');
    const bagIndex = (order.warehouse.bags || []).findIndex((bag) => bag.bagId === bagId);
    if (bagIndex < 0) throw notFound('Bag not found');
    if (order.warehouse.bags[bagIndex].status === 'packed') throw badRequest('Packed bags cannot be changed');
    const item = order.items.find((line) => line.productId === input.productId);
    if (!item || item.pickStatus !== 'picked') throw badRequest('Only picked items can be assigned to a bag');
    const quantity = Number(input.quantity);
    if (!Number.isInteger(quantity) || quantity < 1) throw badRequest('Bag quantity must be a positive whole number');
    const assigned = (order.warehouse.bags || []).flatMap((bag) => bag.items || [])
      .filter((line) => line.productId === input.productId)
      .reduce((sum, line) => sum + Number(line.quantity || 0), 0);
    if (assigned + quantity > item.pickedQuantity) throw badRequest('Cannot pack more than the picked quantity');
    const bags = order.warehouse.bags.map((bag, index) => index === bagIndex
      ? { ...bag, items: [...(bag.items || []), { productId: input.productId, quantity }] }
      : bag);
    const updated = await this.save(orderNumber, { warehouse: { ...order.warehouse, stage: 'packing', bags } });
    await this.activity({ orderNumber, productId: input.productId, type: 'item_bagged', message: `${user.name} assigned ${quantity} ${item.name} to ${bagId}`, user });
    return updated;
  },

  async packBag(orderNumber, bagId, user) {
    const order = await this.getOrder(orderNumber);
    if (!order) throw notFound('Order not found');
    rejectCancelled(order);
    if (order.warehouse.stage !== 'packing' || order.warehouse.claimedBy !== user.id) throw badRequest('Order is not being packed by you');
    const bagIndex = (order.warehouse.bags || []).findIndex((bag) => bag.bagId === bagId);
    if (bagIndex < 0) throw notFound('Bag not found');
    const bag = order.warehouse.bags[bagIndex];
    if (!bag.items?.length) throw badRequest('Assign items to the bag before packing it');
    const bags = order.warehouse.bags.map((item, index) => index === bagIndex
      ? { ...item, status: 'packed', packedBy: user.id, packedAt: new Date() }
      : item);
    const updated = await this.save(orderNumber, { 'warehouse.bags': bags });
    await this.activity({ orderNumber, type: 'bag_packed', message: `${user.name} packed ${bagId}`, user });
    return updated;
  },

  async ready(orderNumber, user) {
    const order = await this.getOrder(orderNumber);
    if (!order) throw notFound('Order not found');
    rejectCancelled(order);
    if (order.warehouse.stage !== 'packing' || order.warehouse.claimedBy !== user.id) throw badRequest('Order is not being packed by you');
    if (!order.warehouse.bags?.length || order.warehouse.bags.some((bag) => bag.status !== 'packed')) throw badRequest('Pack every bag before marking the order ready');
    for (const item of order.items.filter((line) => line.pickStatus === 'picked')) {
      const assigned = order.warehouse.bags.flatMap((bag) => bag.items || []).filter((line) => line.productId === item.productId).reduce((sum, line) => sum + Number(line.quantity || 0), 0);
      if (assigned !== item.pickedQuantity) throw badRequest(`All picked ${item.name} must be assigned to bags`);
    }
    const stage = order.fulfilmentMethod === 'pickup' ? 'ready_pickup' : 'ready_dispatch';
    const updated = await this.save(orderNumber, { 'warehouse.stage': stage, 'warehouse.packedAt': new Date(), 'warehouse.readyAt': new Date() });
    await this.activity({ orderNumber, type: 'order_ready', message: `${user.name} marked the order ${stageLabel(stage).toLowerCase()}`, user });
    return updated;
  },

  async pickup(orderNumber, verification, user) {
    const order = await this.getOrder(orderNumber);
    if (!order) throw notFound('Order not found');
    rejectCancelled(order);
    if (order.warehouse.stage !== 'ready_pickup') throw badRequest('Order is not ready for customer pickup');
    if (!verification.trim()) throw badRequest('Pickup verification is required');
    if (!order.inventoryCommittedAt && order.inventoryReservedAt) {
      await inventoryRepository.commit(order.items);
    }
    const updated = await this.save(orderNumber, {
      'warehouse.stage': 'collected',
      'warehouse.pickupVerifiedBy': user.id,
      'warehouse.pickupVerifiedAt': new Date(),
      status: 'delivered',
      inventoryCommittedAt: new Date()
    });
    await this.activity({ orderNumber, type: 'pickup_completed', message: `${user.name} completed simulated customer pickup`, user });
    return updated;
  },

  async handover(orderNumber, user) {
    const order = await this.getOrder(orderNumber);
    if (!order) throw notFound('Order not found');
    rejectCancelled(order);
    if (order.warehouse.stage !== 'ready_dispatch') throw badRequest('Order is not ready for dispatch handover');
    const updated = await this.save(orderNumber, { 'warehouse.handedOverAt': new Date() });
     await this.activity({ orderNumber, type: 'dispatch_handover', message: `${user.name} recorded dispatch handover for admin rider assignment`, user });
    return updated;
  }
};
