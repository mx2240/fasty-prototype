import { env } from '../config/env.js';
import { Order } from '../models/Order.js';
import { memoryStore } from './memoryStore.js';

const normalize = (doc) => {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const { _id, __v, ...rest } = obj;
  return { ...rest, id: String(_id ?? obj.id ?? obj.orderNumber) };
};

export const orderRepository = {
  async create(order) {
    if (env.dbMode === 'mongodb') {
      const doc = await Order.create(order);
      return normalize(doc);
    }
    const record = {
      ...order,
      id: order.orderNumber,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    memoryStore.orders.unshift(record);
    return normalize(record);
  },

  async findByOrderNumber(orderNumber) {
    if (env.dbMode === 'mongodb') {
      const doc = await Order.findOne({ orderNumber }).lean();
      return doc ? normalize(doc) : null;
    }
    const record = memoryStore.orders.find((o) => o.orderNumber === orderNumber);
    return record ? normalize(record) : null;
  },

  async list() {
    if (env.dbMode === 'mongodb') {
      const docs = await Order.find().sort({ createdAt: -1 }).lean();
      return docs.map(normalize);
    }
    return memoryStore.orders.map(normalize);
  }
};
