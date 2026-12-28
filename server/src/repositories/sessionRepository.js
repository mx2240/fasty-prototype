import { randomUUID } from 'node:crypto';
import { memoryStore } from './memoryStore.js';
import { env } from '../config/env.js';

/**
 * Demo-only session store. Tokens are random in-memory UUIDs with no secrets
 * and no real authentication — suitable strictly for the evaluation prototype.
 */
export const sessionRepository = {
  create(userId) {
    const token = randomUUID();
    memoryStore.demoSessions.set(token, { userId, createdAt: new Date() });
    return token;
  },

  createCustomerSession(userId) {
    const token = randomUUID();
    memoryStore.demoSessions.set(token, { userId, type: 'customer', createdAt: new Date() });
    return token;
  },

  getUserId(token) {
    const session = memoryStore.demoSessions.get(token);
    if (!session) return null;
    if (Date.now() - new Date(session.createdAt).getTime() > env.sessionTtlMs) {
      memoryStore.demoSessions.delete(token);
      return null;
    }
    return session.userId ?? null;
  },

  revoke(token) {
    return memoryStore.demoSessions.delete(token);
  }
};
