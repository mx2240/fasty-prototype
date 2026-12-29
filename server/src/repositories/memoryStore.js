import {
  SAMPLE_PRODUCTS,
  SAMPLE_USERS,
  SAMPLE_ORDERS,
  INITIAL_THEME,
  SAMPLE_PROMOTIONS,
  SAMPLE_BANNERS,
  SAMPLE_STORE_SETTINGS
} from '../data/sampleData.js';
import { barcodeFromSeed } from '../utils/barcode.js';

const clone = (value) => JSON.parse(JSON.stringify(value));

/** In-memory collections used when DB_MODE=memory. */
export const memoryStore = {
  products: clone(SAMPLE_PRODUCTS).map((product, index, products) => ({
    ...product,
    barcode: product.barcode || barcodeFromSeed(product.id || product.slug || index, new Set(products.map((item) => item.barcode).filter(Boolean)))
  })),
  users: clone(SAMPLE_USERS),
  orders: clone(SAMPLE_ORDERS),
  theme: clone(INITIAL_THEME),
  promotions: clone(SAMPLE_PROMOTIONS),
  banners: clone(SAMPLE_BANNERS),
  storeSettings: clone(SAMPLE_STORE_SETTINGS),
  inventoryMovements: [],
  warehouseActivities: [],
  demoSessions: new Map(),
  paymentIdempotency: new Map(),
  paymentAttempts: [],

  reset() {
    this.products = clone(SAMPLE_PRODUCTS).map((product, index, products) => ({
      ...product,
      barcode: product.barcode || barcodeFromSeed(product.id || product.slug || index, new Set(products.map((item) => item.barcode).filter(Boolean)))
    }));
    this.users = clone(SAMPLE_USERS);
    this.orders = clone(SAMPLE_ORDERS);
    this.theme = clone(INITIAL_THEME);
    this.promotions = clone(SAMPLE_PROMOTIONS);
    this.banners = clone(SAMPLE_BANNERS);
    this.storeSettings = clone(SAMPLE_STORE_SETTINGS);
    this.inventoryMovements = [];
    this.warehouseActivities = [];
    this.demoSessions.clear();
    this.paymentIdempotency.clear();
    this.paymentAttempts = [];
  }
};
