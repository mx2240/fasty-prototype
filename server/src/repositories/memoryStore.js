import { SAMPLE_PRODUCTS, SAMPLE_USERS, SAMPLE_ORDERS, INITIAL_THEME } from '../data/sampleData.js';

const clone = (value) => JSON.parse(JSON.stringify(value));

/** In-memory collections used when DB_MODE=memory. */
export const memoryStore = {
  products: clone(SAMPLE_PRODUCTS),
  users: clone(SAMPLE_USERS),
  orders: clone(SAMPLE_ORDERS),
  theme: clone(INITIAL_THEME),
  demoSessions: new Map(),

  reset() {
    this.products = clone(SAMPLE_PRODUCTS);
    this.users = clone(SAMPLE_USERS);
    this.orders = clone(SAMPLE_ORDERS);
    this.theme = clone(INITIAL_THEME);
    this.demoSessions.clear();
  }
};
