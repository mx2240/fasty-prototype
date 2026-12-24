import { STORAGE_KEYS } from '../config/storefront.js';

export function readRecentOrders() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.recentOrders);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

export function rememberOrder(orderNumber) {
  if (!orderNumber) return;
  try {
    const next = [orderNumber, ...readRecentOrders().filter((id) => id !== orderNumber)].slice(0, 5);
    window.localStorage.setItem(STORAGE_KEYS.recentOrders, JSON.stringify(next));
  } catch {
    // Storage optional.
  }
}
