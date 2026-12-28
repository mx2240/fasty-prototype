import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { memoryStore } from './memoryStore.js';
import { notFound } from '../utils/ApiError.js';
import crypto from 'node:crypto';

const normalize = (doc) => {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const { passwordHash: _passwordHash, ...safe } = obj;
  return { ...safe, id: String(obj._id ?? obj.id) };
};

export const userRepository = {
  async list() {
    if (env.dbMode === 'mongodb') {
      const docs = await User.find({ isActive: true }).sort({ role: 1, name: 1 }).lean();
      return docs.map(normalize);
    }
    return memoryStore.users.filter((u) => u.isActive !== false).map(normalize);
  },

  /** All users including inactive ones (admin user list). */
  async listAll() {
    if (env.dbMode === 'mongodb') {
      const docs = await User.find({}).sort({ role: 1, name: 1 }).lean();
      return docs.map(normalize);
    }
    return memoryStore.users.map(normalize);
  },

  async findByEmail(email) {
    const normalized = email.trim().toLowerCase();
    if (env.dbMode === 'mongodb') {
      const doc = await User.findOne({ email: normalized, isActive: true }).lean();
      return doc ? normalize(doc) : null;
    }
    const user = memoryStore.users.find(
      (u) => u.email.toLowerCase() === normalized && u.isActive !== false
    );
    return user ? normalize(user) : null;
  },

  async findByEmailWithPassword(email) {
    const normalized = email.trim().toLowerCase();
    if (env.dbMode === 'mongodb') {
      const doc = await User.findOne({ email: normalized, isActive: true }).select('+passwordHash').lean();
      return doc ? { ...doc, id: String(doc._id ?? doc.id) } : null;
    }
    return memoryStore.users.find(
      (u) => u.email.toLowerCase() === normalized && u.isActive !== false
    ) || null;
  },

  async createCustomer({ name, email, phone = '', area = 'Kumasi', passwordHash }) {
    const normalized = email.trim().toLowerCase();
    if (await this.findByEmail(normalized)) throw new Error('EMAIL_EXISTS');
    if (env.dbMode === 'mongodb') {
      const doc = await User.create({
        name: name.trim(), email: normalized, phone, area, passwordHash,
        role: 'customer', isSample: false, isActive: true
      });
      return normalize(doc);
    }
    const record = {
      id: `usr-${crypto.randomUUID()}`, name: name.trim(), email: normalized, phone, area,
      passwordHash, role: 'customer', isSample: false, isActive: true
    };
    memoryStore.users.push(record);
    return normalize(record);
  },

  async findById(id) {
    if (env.dbMode === 'mongodb') {
      const doc = await User.findOne({ _id: id, isActive: true }).lean();
      return doc ? normalize(doc) : null;
    }
    const user = memoryStore.users.find((u) => u.id === id && u.isActive !== false);
    return user ? normalize(user) : null;
  },

  /**
   * Updates a user by id (or email) and merges the patch.
   */
  async update(id, patch) {
    if (env.dbMode === 'mongodb') {
      const doc = await User.findOne({ $or: [{ _id: id }, { email: id }] });
      if (!doc) throw notFound('User not found');
      const updated = await User.findById(doc._id).set(patch).save();
      return normalize(updated);
    }
    const record = memoryStore.users.find((u) => u.id === id || u.email === id);
    if (!record) throw notFound('User not found');
    Object.assign(record, patch);
    return normalize(record);
  }
};
