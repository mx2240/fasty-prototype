import { randomUUID } from 'node:crypto';
import { memoryStore } from './memoryStore.js';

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

  getUserId(token) {
    return memoryStore.demoSessions.get(token)?.userId ?? null;
  },

  revoke(token) {
    return memoryStore.demoSessions.delete(token);
  }
};
