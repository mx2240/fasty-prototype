import { randomInt, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';
import { Order } from '../models/Order.js';
import { WarehouseActivity } from '../models/WarehouseActivity.js';
import { memoryStore } from './memoryStore.js';
import { inventoryRepository } from './inventoryRepository.js';
import { assertFulfilmentEligible, isTerminalFulfilmentOrder } from '../utils/fulfilmentEligibility.js';
import { badRequest, conflict, notFound } from '../utils/ApiError.js';
import { generateQrReference, qrReferencesMatch } from '../utils/qr.js';
import { runInTransaction } from './transaction.js';
import { getActiveMongoSession, sessionOptions } from './transactionSession.js';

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
  // Pickup PINs are only ever returned through the owning customer's tracking endpoint.
  delete order.warehouse.pickupPin;
  order.items = (order.items || []).map((item) => ({
    ...item,
    pickedQuantity: Number(item.pickedQuantity || 0),
    pickStatus: item.pickStatus || 'pending',
    issueType: item.issueType || '',
    issueNote: item.issueNote || ''
  }));
  return order;
};

const generatedPin = () => String(randomInt(100000, 1000000));
const pinsMatch = (expected, submitted) => {
  if (typeof expected !== 'string' || typeof submitted !== 'string') return false;
  const expectedBuffer = Buffer.from(expected);
  const submittedBuffer = Buffer.from(submitted);
  return expectedBuffer.length === submittedBuffer.length
    && timingSafeEqual(expectedBuffer, submittedBuffer);
};

async function generateUniquePickupPin() {
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const candidate = generatedPin();
    const exists = env.dbMode === 'mongodb'
      ? await Order.exists({ fulfilmentMethod: 'pickup', 'warehouse.pickupPin': candidate })
      : memoryStore.orders.some(
        (order) => order.fulfilmentMethod === 'pickup' && order.warehouse?.pickupPin === candidate
      );
    if (!exists) return candidate;
  }
  throw conflict('Could not generate a unique pickup PIN. Please try again.');
}

async function generateUniqueBagQr() {
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const candidate = generateQrReference();
    const exists = env.dbMode === 'mongodb'
      ? await Order.exists({ 'warehouse.bags.qrReference': candidate })
      : memoryStore.orders.some((order) => (order.warehouse?.bags || []).some((bag) => bag.qrReference === candidate));
    if (!exists) return candidate;
  }
  throw conflict('Could not generate a unique delivery-bag QR reference. Please try again.');
}

async function commitInventoryForFinalFulfilment(order) {
  if (!order.inventoryReservedAt || order.inventoryCommittedAt) return;
  const state = order.inventoryReservation?.state;
  if (state && state !== 'reserved') return;
  await inventoryRepository.commit(order.items);
}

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
const rejectCancellationOrTerminal = (order) => {
  if (order.status === 'cancelled') throw badRequest('Cancelled orders cannot be processed');
  if (order.cancellation?.status === 'pending' || order.status === 'cancellation_requested') {
    throw conflict('Order operations are paused while cancellation is pending review');
  }
  if (isTerminalFulfilmentOrder(order)) throw badRequest('This order is already fulfilled');
};
const rejectCancelled = (order) => {
  rejectCancellationOrTerminal(order);
  assertFulfilmentEligible(order, 'Unpaid or payment-failed orders cannot enter fulfilment');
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
      if (order.status === 'payment_pending'
        || order.status === 'payment_failed'
        || order.status === 'cancellation_requested'
        || order.status === 'cancelled'
        || order.status === 'delivered'
        || order.status === 'collected'
        || ['simulated_pending', 'simulated_failed', 'verified_failure'].includes(order.payment?.status)
        || ['pending', 'approved'].includes(order.cancellation?.status)) return false;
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
      return normalize(await Order.findOneAndUpdate(
        { orderNumber },
        { $set: patch, $inc: { stateVersion: 1 } },
        { new: true, runValidators: true }
      ).lean());
    }
    const index = memoryStore.orders.findIndex((order) => order.orderNumber === orderNumber);
    if (index < 0) return null;
    memoryStore.orders[index] = { ...applyPatch(memoryStore.orders[index], patch), updatedAt: now() };
    memoryStore.orders[index].stateVersion = (memoryStore.orders[index].stateVersion || 0) + 1;
    return normalize(memoryStore.orders[index]);
  },

  async activity({ orderNumber = '', productId = '', type, message, user }) {
    const record = { orderNumber, productId, type, message, userId: user.id, userName: user.name, createdAt: now(), metadata: {} };
    if (env.dbMode === 'mongodb') {
      const [activity] = await WarehouseActivity.create(
        [record],
        sessionOptions(getActiveMongoSession())
      );
      return activity.toObject();
    }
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
    rejectCancellationOrTerminal(order);
    if (!['placed', 'confirmed'].includes(order.status)) {
      throw badRequest('Only placed or confirmed incoming orders can be claimed');
    }
    if (order.warehouse.claimedBy) throw conflict('This order has already been claimed');
    if (order.warehouse.stage !== 'new') {
      throw badRequest('Only placed or confirmed incoming orders can be claimed');
    }
    assertFulfilmentEligible(order, 'Unpaid or payment-failed orders cannot enter fulfilment');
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
    if (input.barcode) {
      const { catalogRepository } = await import('./catalogRepository.js');
      const scanned = await catalogRepository.findByBarcode(input.barcode);
      if (!scanned || scanned.id !== item.productId) {
        throw badRequest('Scanned product does not match this order item');
      }
    }
    if (item.pickStatus !== 'pending') {
      throw badRequest('This item has already been confirmed; duplicate scans are not counted');
    }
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
    const totalBags = sequence;
    const bag = {
      bagId: `BAG-${orderNumber}-${String(sequence).padStart(2, '0')}`,
      sequence,
      totalBags,
      qrReference: await generateUniqueBagQr(),
      qrGeneratedAt: new Date(),
      status: 'open',
      items: []
    };
    const updated = await this.save(orderNumber, {
      'warehouse.stage': 'packing',
      'warehouse.bags': [...bags.map((item) => ({ ...item, totalBags })), bag]
    });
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
    const readyAt = new Date();
    const patch = {
      'warehouse.stage': stage,
      'warehouse.packedAt': readyAt,
      'warehouse.readyAt': readyAt
    };
    if (order.fulfilmentMethod === 'pickup') {
      // Generated exactly once when the order becomes ready for collection.
      patch['warehouse.pickupPin'] = await generateUniquePickupPin();
      patch['warehouse.pickupPinGeneratedAt'] = readyAt;
      patch['warehouse.pickupPinUsedAt'] = null;
    }
    // Keep the old order-level reference as a compatibility alias only. New
    // labels and verification always use the distinct per-bag references.
    const bags = await Promise.all((order.warehouse.bags || []).map(async (bag) => ({
      ...bag,
      totalBags: order.warehouse.bags.length,
      qrReference: bag.qrReference || await generateUniqueBagQr(),
      qrGeneratedAt: bag.qrGeneratedAt || readyAt,
      warehouseQrVerifiedAt: bag.warehouseQrVerifiedAt || null,
      warehouseQrVerifiedBy: bag.warehouseQrVerifiedBy || '',
      riderQrVerifiedAt: bag.riderQrVerifiedAt || null,
      riderQrVerifiedBy: bag.riderQrVerifiedBy || ''
    })));
    patch['warehouse.bags'] = bags;
    patch['warehouse.qrReference'] = bags[0]?.qrReference || generateQrReference();
    patch['warehouse.qrGeneratedAt'] = readyAt;
    patch['warehouse.qrVerifiedAt'] = null;
    patch['warehouse.qrVerifiedBy'] = '';
    const updated = await this.save(orderNumber, patch);
    await this.activity({ orderNumber, type: 'order_ready', message: `${user.name} marked the order ${stageLabel(stage).toLowerCase()}`, user });
    return updated;
  },

  async pickup(orderNumber, verification, user) {
    const submittedPin = typeof verification === 'string' ? verification.trim() : '';
    if (!submittedPin) throw badRequest('Customer pickup PIN is required');

    if (env.dbMode === 'mongodb') {
      const current = await this.getOrder(orderNumber);
      if (!current) throw notFound('Order not found');
      rejectCancelled(current);
      if (current.fulfilmentMethod !== 'pickup') {
        throw badRequest('Pickup verification is only available for pickup orders');
      }
      if (
        current.warehouse.stage === 'collected'
        || current.status === 'delivered'
        || current.warehouse.pickupVerifiedAt
        || current.warehouse.pickupPinUsedAt
      ) {
        throw badRequest('This customer pickup has already been verified');
      }
      if (current.warehouse.stage !== 'ready_pickup') {
        throw badRequest('Order is not ready for customer pickup');
      }

      const verifiedAt = new Date();
      const updated = await runInTransaction(async () => {
        const claimed = await Order.findOneAndUpdate(
          {
            orderNumber,
            fulfilmentMethod: 'pickup',
            status: { $nin: ['cancelled', 'delivered', 'cancellation_requested'] },
            'cancellation.status': { $nin: ['pending', 'approved'] },
            stateVersion: current.stateVersion || 0,
            'warehouse.stage': 'ready_pickup',
            'warehouse.pickupPin': submittedPin,
            'warehouse.pickupPinUsedAt': null,
            'warehouse.pickupVerifiedAt': null
          },
          { $set: {
            'inventoryReservation.state': current.inventoryReservedAt && !current.inventoryCommittedAt
              ? 'commit_pending'
              : current.inventoryReservation?.state
          } },
          { new: true, runValidators: true, ...sessionOptions(getActiveMongoSession()) }
        ).lean();
        if (!claimed) {
          const latest = await this.getOrder(orderNumber);
          if (!latest) throw notFound('Order not found');
          rejectCancelled(latest);
          throw latest.warehouse.stage === 'collected' || latest.status === 'delivered'
            ? badRequest('This customer pickup has already been verified')
            : badRequest('The customer pickup PIN is incorrect');
        }
        if (current.inventoryReservedAt && !current.inventoryCommittedAt
          && (!current.inventoryReservation?.state || current.inventoryReservation.state === 'reserved')) {
          await inventoryRepository.commit(current.items);
        }
        const final = await Order.findOneAndUpdate(
          {
            orderNumber,
            stateVersion: claimed.stateVersion,
            'warehouse.stage': 'ready_pickup'
          },
          { $set: {
            status: 'delivered',
            'warehouse.stage': 'collected',
            'warehouse.pickupVerifiedBy': user.id,
            'warehouse.pickupVerifiedAt': verifiedAt,
            'warehouse.pickupPinUsedAt': verifiedAt,
            'warehouse.pickupPin': '',
            inventoryCommittedAt: verifiedAt,
            'inventoryReservation.state': 'committed',
            'inventoryReservation.committedAt': verifiedAt
          }, $inc: { stateVersion: 1 } },
          { new: true, runValidators: true, ...sessionOptions(getActiveMongoSession()) }
        ).lean();
        if (!final) throw conflict('The pickup changed before inventory commitment completed');
        return normalize(final);
      });
      await this.activity({
        orderNumber,
        type: 'pickup_completed',
        message: `${user.name} completed customer pickup verification`,
        user
      });
      return updated;
    }

    // Memory mode: run through the isolated transaction draft so inventory and order changes roll back together.
    return runInTransaction(async () => {
    const record = memoryStore.orders.find((order) => order.orderNumber === orderNumber);
    if (!record) throw notFound('Order not found');
    const current = normalize(record);
    rejectCancelled(current);
    if (current.fulfilmentMethod !== 'pickup') {
      throw badRequest('Pickup verification is only available for pickup orders');
    }
    if (
      current.warehouse.stage === 'collected'
      || current.status === 'delivered'
      || current.warehouse.pickupVerifiedAt
      || current.warehouse.pickupPinUsedAt
    ) {
      throw badRequest('This customer pickup has already been verified');
    }
    if (current.warehouse.stage !== 'ready_pickup') {
      throw badRequest('Order is not ready for customer pickup');
    }
    const storedPin = record.warehouse?.pickupPin || '';
    if (!storedPin || !pinsMatch(storedPin, submittedPin)) {
      throw badRequest('The customer pickup PIN is incorrect');
    }

    const verifiedAt = new Date();
    const verifiedAtIso = verifiedAt.toISOString();
    if (record.inventoryReservedAt && !record.inventoryCommittedAt
      && (!record.inventoryReservation?.state || record.inventoryReservation.state === 'reserved')) {
      record.inventoryReservation = { ...(record.inventoryReservation || {}), state: 'commit_pending' };
      await inventoryRepository.commit(record.items);
    }
    record.warehouse = {
      ...record.warehouse,
      stage: 'collected',
      pickupVerifiedBy: user.id,
      pickupVerifiedAt: verifiedAtIso,
      pickupPinUsedAt: verifiedAtIso,
      pickupPin: ''
    };
    record.status = 'delivered';
    record.inventoryCommittedAt = verifiedAtIso;
    record.inventoryReservation = {
      ...(record.inventoryReservation || {}),
      state: 'committed',
      committedAt: verifiedAtIso
    };
    record.stateVersion = (record.stateVersion || 0) + 1;
    record.updatedAt = verifiedAtIso;
    const updated = normalize(record);
    await this.activity({
      orderNumber,
      type: 'pickup_completed',
      message: `${user.name} completed customer pickup verification`,
      user
    });
    return updated;
    });
  },

  async handover(orderNumber, user) {
    const order = await this.getOrder(orderNumber);
    if (!order) throw notFound('Order not found');
    rejectCancelled(order);
    if (order.warehouse.stage !== 'ready_dispatch') throw badRequest('Order is not ready for dispatch handover');
    const updated = await this.save(orderNumber, { 'warehouse.handedOverAt': new Date() });
     await this.activity({ orderNumber, type: 'dispatch_handover', message: `${user.name} recorded dispatch handover for admin rider assignment`, user });
    return updated;
  },

  async verifyQr(reference, expectedOrderNumber, user) {
    const records = env.dbMode === 'mongodb'
      ? await Order.find({ $or: [{ 'warehouse.bags.qrReference': { $exists: true, $ne: '' } }, { 'warehouse.qrReference': { $exists: true, $ne: '' } }] }).lean()
      : memoryStore.orders;
    const orderRecord = records.find((item) =>
      (item.warehouse?.bags || []).some((bag) => qrReferencesMatch(bag.qrReference, reference))
      || (!(item.warehouse?.bags || []).some((bag) => bag.qrReference) && qrReferencesMatch(item.warehouse?.qrReference, reference))
    );
    if (!orderRecord) throw notFound('Unknown QR reference');
    if (expectedOrderNumber && orderRecord.orderNumber !== expectedOrderNumber) throw badRequest('This QR code belongs to a different order');
    const order = normalize(orderRecord);
    if (!['ready_dispatch', 'ready_pickup'].includes(order.warehouse.stage)) {
      throw badRequest('This order is not ready for QR verification');
    }
    const bag = (order.warehouse.bags || []).find((item) => qrReferencesMatch(item.qrReference, reference));
    if (!bag) {
      if (order.warehouse.qrVerifiedAt) throw conflict('This QR code has already been verified by the warehouse');
      const updated = await this.save(order.orderNumber, { 'warehouse.qrVerifiedAt': new Date(), 'warehouse.qrVerifiedBy': user.id });
      return { orderNumber: updated.orderNumber, qrVerifiedAt: updated.warehouse.qrVerifiedAt, qrVerifiedBy: updated.warehouse.qrVerifiedBy };
    }
    if (bag.warehouseQrVerifiedAt) throw conflict('This delivery bag QR code has already been verified by the warehouse');
    const verifiedAt = new Date();
    let updated;
    if (env.dbMode === 'mongodb') {
      const updatedDoc = await Order.findOneAndUpdate(
        { orderNumber: order.orderNumber, 'warehouse.bags': { $elemMatch: { qrReference: bag.qrReference, warehouseQrVerifiedAt: null } } },
        { $set: { 'warehouse.bags.$.warehouseQrVerifiedAt': verifiedAt, 'warehouse.bags.$.warehouseQrVerifiedBy': user.id } },
        { new: true, runValidators: true }
      ).lean();
      if (!updatedDoc) throw conflict('This delivery bag QR code has already been verified by the warehouse');
      updated = normalize(updatedDoc);
    } else {
      const record = memoryStore.orders.find((item) => item.orderNumber === order.orderNumber);
      const index = record.warehouse.bags.findIndex((item) => item.qrReference === bag.qrReference);
      if (record.warehouse.bags[index].warehouseQrVerifiedAt) throw conflict('This delivery bag QR code has already been verified by the warehouse');
      record.warehouse.bags[index] = { ...record.warehouse.bags[index], warehouseQrVerifiedAt: verifiedAt.toISOString(), warehouseQrVerifiedBy: user.id };
      updated = normalize(record);
    }
    await this.activity({
      orderNumber: order.orderNumber,
      type: 'qr_verified_warehouse',
      bagId: bag.bagId,
      message: `${user.name} verified delivery bag ${bag.bagId}`,
      user
    });
    return {
      orderNumber: updated.orderNumber,
      bagId: bag.bagId,
      qrVerifiedAt: updated.warehouse.bags.find((item) => item.bagId === bag.bagId).warehouseQrVerifiedAt,
      qrVerifiedBy: updated.warehouse.bags.find((item) => item.bagId === bag.bagId).warehouseQrVerifiedBy
    };
  }
};
