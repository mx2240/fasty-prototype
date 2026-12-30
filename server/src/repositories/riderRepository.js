import { randomInt } from 'node:crypto';
import { env } from '../config/env.js';
import { Order } from '../models/Order.js';
import { memoryStore } from './memoryStore.js';
import { userRepository } from './userRepository.js';
import { warehouseRepository } from './warehouseRepository.js';
import { inventoryRepository } from './inventoryRepository.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/ApiError.js';
import { qrReferencesMatch } from '../utils/qr.js';
import { runInTransaction } from './transaction.js';
import { getActiveMongoSession, sessionOptions } from './transactionSession.js';
import { assertFulfilmentEligible, isTerminalFulfilmentOrder } from '../utils/fulfilmentEligibility.js';

const normalize = (doc) => {
  if (!doc) return null;
  const source = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const order = {
    ...source,
    id: String(source._id ?? source.id ?? source.orderNumber),
    rider: { status: '', ...(source.rider || {}) },
    warehouse: { stage: 'new', ...(source.warehouse || {}) }
  };
  delete order.warehouse.pickupPin;
  return order;
};
const findMemory = (orderNumber) => memoryStore.orders.find((item) => item.orderNumber === orderNumber);
const pin = () => String(randomInt(100000, 1000000));
const rejectCancellationPending = (order) => {
  if (order.cancellation?.status === 'pending' || order.status === 'cancellation_requested') {
    throw conflict('Delivery operations are paused while cancellation is pending review');
  }
  if (order.status === 'cancelled') throw badRequest('Cancelled orders cannot be processed');
  if (isTerminalFulfilmentOrder(order)) throw badRequest('This delivery is already fulfilled');
  assertFulfilmentEligible(order, 'Unpaid or payment-failed orders cannot enter fulfilment');
};
const riderView = (order) => {
  if (!order) return order;
  const view = { ...order, rider: { ...(order.rider || {}) } };
  delete view.rider.deliveryPin;
  return view;
};
const availableView = (order) => ({
  id: order.id,
  orderNumber: order.orderNumber,
  deliveryArea: order.deliveryArea || '',
  fulfilmentMethod: order.fulfilmentMethod,
  itemCount: (order.items || []).reduce((sum, item) => sum + Number(item.quantity || 0), 0),
  bagCount: order.warehouse?.bags?.length || 0,
  deliveryFeeGhs: order.deliveryFeeGhs,
  totalGhs: order.totalGhs,
  warehouse: {
    stage: order.warehouse?.stage || '',
    readyAt: order.warehouse?.readyAt || null,
    handedOverAt: order.warehouse?.handedOverAt || null
  }
});

export const riderRepository = {
  async listAvailable() {
    const records = env.dbMode === 'mongodb'
      ? await Order.find({
        fulfilmentMethod: 'delivery',
        status: { $nin: ['payment_pending', 'payment_failed', 'cancellation_requested', 'cancelled', 'delivered', 'collected'] },
        'payment.status': { $nin: ['simulated_pending', 'simulated_failed', 'verified_failure'] },
        'cancellation.status': { $nin: ['pending', 'approved'] },
        'warehouse.stage': 'ready_dispatch',
        'warehouse.handedOverAt': { $exists: true, $ne: null },
        $or: [{ 'rider.riderId': '' }, { 'rider.riderId': null }, { rider: { $exists: false } }]
      }).sort({ 'warehouse.readyAt': 1, createdAt: 1 }).lean()
      : memoryStore.orders.filter((item) =>
        item.fulfilmentMethod === 'delivery' &&
        item.warehouse?.stage === 'ready_dispatch' &&
        item.warehouse?.handedOverAt &&
        !item.rider?.riderId
      ).filter((item) => !['payment_pending', 'payment_failed', 'cancellation_requested', 'cancelled', 'delivered', 'collected'].includes(item.status));
    return records.map(normalize).map(availableView);
  },
  async listAssigned(riderId, { status = 'all' } = {}) {
    const records = env.dbMode === 'mongodb'
      ? await Order.find({ 'rider.riderId': riderId, fulfilmentMethod: 'delivery' }).sort({ createdAt: -1 }).lean()
      : memoryStore.orders.filter((item) => item.rider?.riderId === riderId && item.fulfilmentMethod === 'delivery');
    return records.map(normalize)
      .filter((order) => status === 'all' || order.rider.status === status)
      .map(riderView);
  },
  async get(orderNumber) {
    const record = env.dbMode === 'mongodb'
      ? await Order.findOne({ orderNumber }).lean()
      : findMemory(orderNumber);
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
    const index = memoryStore.orders.findIndex((item) => item.orderNumber === orderNumber);
    if (index < 0) return null;
    const current = memoryStore.orders[index];
    const next = { ...current };
    for (const [key, value] of Object.entries(patch)) {
      const parts = key.split('.');
      let target = next;
      parts.slice(0, -1).forEach((part) => { target[part] = { ...(target[part] || {}) }; target = target[part]; });
      target[parts.at(-1)] = value;
    }
    memoryStore.orders[index] = { ...next, updatedAt: new Date().toISOString() };
    memoryStore.orders[index].stateVersion = (memoryStore.orders[index].stateVersion || 0) + 1;
    return normalize(memoryStore.orders[index]);
  },
  async assign(orderNumber, riderId, actor) {
    const order = await this.get(orderNumber);
    if (!order) throw notFound('Order not found');
    rejectCancellationPending(order);
    if (order.status === 'cancelled') throw badRequest('Cancelled orders cannot be assigned to a rider');
    if (order.fulfilmentMethod !== 'delivery') throw badRequest('Only delivery orders can be assigned to a rider');
    if (order.warehouse.stage !== 'ready_dispatch' || !order.warehouse.handedOverAt) {
      throw badRequest('Order must be ready and handed over by the warehouse first');
    }
    const rider = (await userRepository.listAll()).find((user) => user.id === riderId && user.role === 'rider' && user.isActive !== false);
    if (!rider) throw badRequest('Select an active rider demo account');
    if (order.rider?.riderId && order.rider.status !== 'issue') {
      if (order.rider.riderId === riderId) throw conflict('This rider is already assigned to the order');
      throw conflict('Order is already assigned to another rider');
    }
    const updated = await this.save(orderNumber, {
      rider: {
        ...(order.rider || {}),
        riderId: rider.id,
        riderName: rider.name,
        assignedAt: new Date(),
        status: 'assigned',
        deliveryPin: order.rider?.deliveryPin || pin(),
        issueType: '',
        issueNote: ''
      }
    });
    await warehouseRepository.activity({
      orderNumber,
      type: 'rider_assigned',
      message: `${actor.name} assigned ${rider.name} to the delivery`,
      user: actor
    });
    return updated;
  },
  /**
   * Self-claim is deliberately separate from admin assignment. The availability
   * predicate is part of the write in MongoDB and the memory mutation has no
   * await between its check and update, so only one concurrent claimant wins.
   */
  async claim(orderNumber, rider) {
    if (!rider || rider.role !== 'rider' || rider.isActive === false) {
      throw forbidden('Only an active rider can claim an order');
    }
    const assignment = {
      riderId: rider.id,
      riderName: rider.name,
      assignedAt: new Date(),
      status: 'assigned',
      deliveryPin: pin(),
      issueType: '',
      issueNote: ''
    };
    let updated;
    if (env.dbMode === 'mongodb') {
      updated = await Order.findOneAndUpdate(
        {
           orderNumber,
           fulfilmentMethod: 'delivery',
           status: { $ne: 'cancellation_requested' },
           'cancellation.status': { $ne: 'pending' },
           'warehouse.stage': 'ready_dispatch',
          'warehouse.handedOverAt': { $exists: true, $ne: null },
          $or: [{ 'rider.riderId': '' }, { 'rider.riderId': null }, { rider: { $exists: false } }]
        },
         { $set: { rider: assignment }, $inc: { stateVersion: 1 } },
        { new: true, runValidators: true }
      ).lean();
      if (!updated) {
        const existing = await Order.findOne({ orderNumber }).lean();
      if (!existing) throw notFound('Order not found');
        rejectCancellationPending(normalize(existing));
        if (existing.rider?.riderId) throw conflict('Order has already been claimed by another rider');
        throw badRequest('Order is not ready and handed over for dispatch');
      }
      updated = normalize(updated);
    } else {
      const index = memoryStore.orders.findIndex((item) =>
        item.orderNumber === orderNumber &&
        item.fulfilmentMethod === 'delivery' &&
        item.status !== 'cancellation_requested' &&
        item.cancellation?.status !== 'pending' &&
        item.warehouse?.stage === 'ready_dispatch' &&
        item.warehouse?.handedOverAt &&
        !item.rider?.riderId
      );
      if (index < 0) {
        const existing = memoryStore.orders.find((item) => item.orderNumber === orderNumber);
        if (!existing) throw notFound('Order not found');
        if (existing.rider?.riderId) throw conflict('Order has already been claimed by another rider');
        throw badRequest('Order is not ready and handed over for dispatch');
      }
      const current = memoryStore.orders[index];
      memoryStore.orders[index] = {
        ...current,
        rider: assignment,
        stateVersion: (current.stateVersion || 0) + 1,
        updatedAt: new Date().toISOString()
      };
      updated = normalize(memoryStore.orders[index]);
    }
    await warehouseRepository.activity({
      orderNumber,
      type: 'rider_claimed',
      message: `${rider.name} claimed the delivery`,
      user: rider
    });
    return updated;
  },
  async collect(orderNumber, riderId, bagIds, user, qrReference) {
    const order = await this.get(orderNumber);
    if (!order) throw notFound('Order not found');
    rejectCancellationPending(order);
    if (order.status === 'cancelled') throw badRequest('Cancelled orders cannot be collected');
    if (order.rider?.riderId !== riderId) throw forbidden('This delivery is not assigned to you');
    if (order.rider.status !== 'assigned') throw badRequest('This delivery cannot be collected in its current state');
    if (!order.warehouse.handedOverAt) throw badRequest('Warehouse handover has not been recorded');
    if (qrReference) {
      if (!qrReferencesMatch(order.warehouse.qrReference, qrReference)) {
        throw badRequest('This QR code does not belong to the assigned order');
      }
      if (order.rider.qrVerifiedAt) throw conflict('This order QR code has already been verified by this rider');
    }
    const requiredBags = order.warehouse.bags || [];
    const expected = requiredBags.map((bag) => bag.bagId).sort();
    const received = [...bagIds].sort();
    if (new Set(received).size !== received.length
      || expected.length !== received.length
      || expected.some((id, index) => id !== received[index])) {
      throw badRequest('Bag verification failed: expected exactly the warehouse bag references');
    }
    /*
     * Collection is based only on persisted verification state. Bag IDs identify
     * the physical bags being handed over; they are not authentication and must
     * never substitute for QR verification.
     *
     * New/migrated orders use one QR reference per bag. A legacy order is safe
     * to collect only when it has no bag references at all and has the older
     * order-level reference, which the rider must have verified separately.
     * Mixed or missing references are deliberately rejected rather than
     * silently converted into verified bags.
     */
    const hasBagReferences = requiredBags.some((bag) => Boolean(bag.qrReference));
    const allBagsHaveReferences = requiredBags.length > 0
      && requiredBags.every((bag) => Boolean(bag.qrReference));
    if (hasBagReferences) {
      if (!allBagsHaveReferences || requiredBags.some((bag) => !bag.riderQrVerifiedAt)) {
        throw badRequest('Verify every individual delivery-bag QR before collection');
      }
    } else if (!order.warehouse.qrReference || !order.rider.qrVerifiedAt) {
      throw badRequest('Verify the legacy order QR before collection');
    }
    /*
     * Collection is one conditional state transition. The MongoDB branch issues
     * a single atomic findOneAndUpdate whose filter re-asserts the stateVersion,
     * lifecycle status and rider assignment that all passed the checks above;
     * the memory branch re-checks those same guards synchronously immediately
     * before mutating, with no await in between. Concurrent or duplicate
     * attempts therefore cannot both succeed, cannot write a second activity
     * record, and cannot leave a partial update behind when rejected.
     */
    const collectedAt = new Date();
    const expectedVersion = Number(order.stateVersion || 0);
    const patch = {
      status: 'out_for_delivery',
      'rider.status': 'collected',
      'rider.collectedAt': collectedAt
    };
    return runInTransaction(async () => {
      let updated;
      if (env.dbMode === 'mongodb') {
        const session = getActiveMongoSession();
        const doc = await Order.findOneAndUpdate(
          {
            orderNumber,
            stateVersion: expectedVersion,
            status: order.status,
            'rider.riderId': riderId,
            'rider.status': 'assigned'
          },
          { $set: patch, $inc: { stateVersion: 1 } },
          { new: true, runValidators: true, ...sessionOptions(session) }
        ).lean();
        if (!doc) throw conflict('Delivery changed before collection could be confirmed');
        updated = normalize(doc);
      } else {
        const index = memoryStore.orders.findIndex((item) => item.orderNumber === orderNumber);
        if (index < 0) throw notFound('Order not found');
        const record = memoryStore.orders[index];
        if ((record.stateVersion || 0) !== expectedVersion
          || record.status !== order.status
          || record.rider?.riderId !== riderId
          || record.rider?.status !== 'assigned') {
          throw conflict('Delivery changed before collection could be confirmed');
        }
        memoryStore.orders[index] = {
          ...record,
          status: 'out_for_delivery',
          rider: { ...record.rider, status: 'collected', collectedAt },
          stateVersion: expectedVersion + 1,
          updatedAt: collectedAt.toISOString()
        };
        updated = normalize(memoryStore.orders[index]);
      }
      await warehouseRepository.activity({
        orderNumber,
        type: 'rider_collected',
        message: `${user.name} collected ${expected.length} verified bag(s)`,
        user
      });
      return updated;
    });
  },
  async verifyQr(orderNumber, riderId, reference, user) {
    const order = await this.get(orderNumber);
    if (!order) throw notFound('Delivery not found');
    rejectCancellationPending(order);
    if (order.rider?.riderId !== riderId) throw forbidden('This delivery is not assigned to you');
    if (order.rider.status !== 'assigned') throw badRequest('QR verification is only available before collection');
    const bag = (order.warehouse?.bags || []).find((item) => qrReferencesMatch(item.qrReference, reference));
    const legacyReference = !bag && !(order.warehouse?.bags || []).some((item) => item.qrReference)
      && qrReferencesMatch(order.warehouse?.qrReference, reference);
    if (!bag && !legacyReference) {
      throw badRequest('This QR code does not belong to the assigned order');
    }
    if (legacyReference) {
      if (order.rider.qrVerifiedAt) throw conflict('This order QR code has already been verified by this rider');
      const updated = await this.save(orderNumber, { 'rider.qrVerifiedAt': new Date(), 'rider.qrVerifiedBy': riderId });
      await warehouseRepository.activity({ orderNumber, type: 'qr_verified_rider', message: `${user.name} verified the legacy delivery QR code`, user });
      return updated;
    }
    if (bag.riderQrVerifiedAt) throw conflict('This delivery bag QR code has already been verified by this rider');
    const verifiedAt = new Date();
    let updated;
    if (env.dbMode === 'mongodb') {
      const doc = await Order.findOneAndUpdate(
        { orderNumber, 'rider.riderId': riderId, 'rider.status': 'assigned', 'warehouse.bags': { $elemMatch: { qrReference: bag.qrReference, riderQrVerifiedAt: null } } },
        { $set: { 'warehouse.bags.$.riderQrVerifiedAt': verifiedAt, 'warehouse.bags.$.riderQrVerifiedBy': riderId } },
        { new: true, runValidators: true }
      ).lean();
      if (!doc) throw conflict('This delivery bag QR code has already been verified by this rider');
      updated = normalize(doc);
    } else {
      const record = findMemory(orderNumber);
      const index = record.warehouse.bags.findIndex((item) => item.qrReference === bag.qrReference);
      if (record.warehouse.bags[index].riderQrVerifiedAt) throw conflict('This delivery bag QR code has already been verified by this rider');
      record.warehouse.bags[index] = { ...record.warehouse.bags[index], riderQrVerifiedAt: verifiedAt.toISOString(), riderQrVerifiedBy: riderId };
      updated = normalize(record);
    }
    await warehouseRepository.activity({
      orderNumber,
      type: 'qr_verified_rider',
      bagId: bag.bagId,
      message: `${user.name} verified delivery bag ${bag.bagId}`,
      user
    });
    return updated;
  },
  async deliver(orderNumber, riderId, submittedPin, user) {
    const order = await this.get(orderNumber);
    if (!order) throw notFound('Order not found');
    rejectCancellationPending(order);
    if (order.rider?.riderId !== riderId) throw forbidden('This delivery is not assigned to you');
    if (order.status !== 'out_for_delivery' || order.rider.status !== 'collected') {
      throw badRequest('Delivery must be collected before confirmation');
    }
    if (order.rider.deliveryPin !== submittedPin) throw badRequest('The simulated delivery PIN is incorrect');
    const deliveredAt = new Date();
    const updated = await runInTransaction(async () => {
      if (env.dbMode === 'mongodb') {
        const session = getActiveMongoSession();
        const claimed = await Order.findOneAndUpdate(
          {
            orderNumber,
            stateVersion: order.stateVersion || 0,
            status: 'out_for_delivery',
            'rider.riderId': riderId,
            'rider.status': 'collected',
            'cancellation.status': { $nin: ['pending', 'approved'] }
          },
          { $set: {
            'inventoryReservation.state': order.inventoryReservedAt && !order.inventoryCommittedAt
              ? 'commit_pending'
              : (order.inventoryReservation?.state || 'committed')
          } },
          { new: true, runValidators: true, ...sessionOptions(session) }
        ).lean();
        if (!claimed) throw conflict('Delivery changed before confirmation could be claimed');
        if (order.inventoryReservedAt && !order.inventoryCommittedAt
          && (!order.inventoryReservation?.state || order.inventoryReservation.state === 'reserved')) {
          await inventoryRepository.commit(order.items);
        }
        const final = await Order.findOneAndUpdate(
          { orderNumber, stateVersion: claimed.stateVersion },
          { $set: {
            status: 'delivered',
            'rider.status': 'delivered',
            'rider.deliveredAt': deliveredAt,
            'rider.deliveryPinUsedAt': deliveredAt,
            inventoryCommittedAt: deliveredAt,
            'inventoryReservation.state': 'committed',
            'inventoryReservation.committedAt': deliveredAt
          }, $inc: { stateVersion: 1 } },
          { new: true, runValidators: true, ...sessionOptions(session) }
        ).lean();
        if (!final) throw conflict('Delivery changed before inventory commitment completed');
        return normalize(final);
      }

      const record = memoryStore.orders.find((item) => item.orderNumber === orderNumber);
      if (!record || record.stateVersion !== (order.stateVersion || 0)
        || record.status !== 'out_for_delivery' || record.rider?.riderId !== riderId
        || record.rider?.status !== 'collected') throw conflict('Delivery changed before confirmation could be claimed');
      if (record.inventoryReservedAt && !record.inventoryCommittedAt
        && (!record.inventoryReservation?.state || record.inventoryReservation.state === 'reserved')) {
        record.inventoryReservation = { ...(record.inventoryReservation || {}), state: 'commit_pending' };
        await inventoryRepository.commit(record.items);
      }
      record.status = 'delivered';
      record.rider.status = 'delivered';
      record.rider.deliveredAt = deliveredAt.toISOString();
      record.rider.deliveryPinUsedAt = deliveredAt.toISOString();
      record.inventoryCommittedAt = deliveredAt.toISOString();
      record.inventoryReservation = { ...(record.inventoryReservation || {}), state: 'committed', committedAt: deliveredAt.toISOString() };
      record.stateVersion = (record.stateVersion || 0) + 1;
      record.updatedAt = deliveredAt.toISOString();
      return normalize(record);
    });
    await warehouseRepository.activity({
      orderNumber,
      type: 'delivery_completed',
      message: `${user.name} completed delivery with the simulated PIN`,
      user
    });
    return updated;
  },
  async reportIssue(orderNumber, riderId, input, user) {
    const order = await this.get(orderNumber);
    if (!order) throw notFound('Order not found');
    rejectCancellationPending(order);
    if (order.rider?.riderId !== riderId) throw forbidden('This delivery is not assigned to you');
    if (['delivered', 'cancelled'].includes(order.status)) throw badRequest('Completed deliveries cannot receive new issues');
    const updated = await this.save(orderNumber, {
      'rider.status': 'issue',
      'rider.issueType': input.issueType,
      'rider.issueNote': input.note,
      'rider.issueAt': new Date()
    });
    await warehouseRepository.activity({
      orderNumber,
      type: 'delivery_issue',
      message: `${user.name} reported ${input.issueType}: ${input.note}`,
      user
    });
    return updated;
  },
  async listIssues() {
    const records = env.dbMode === 'mongodb'
      ? await Order.find({ 'rider.status': 'issue' }).sort({ 'rider.issueAt': -1 }).lean()
      : memoryStore.orders.filter((item) => item.rider?.status === 'issue');
    return records.map(normalize);
  }
};
