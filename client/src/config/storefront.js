/**
 * Fictional Kumasi storefront configuration for the evaluation prototype.
 * Delivery areas are sample labels only — real delivery coverage is not configured.
 */
export const SAMPLE_DELIVERY_AREAS = [
  'Adum, Kumasi',
  'Bantama, Kumasi',
  'Asokwa, Kumasi',
  'Suame, Kumasi',
  'Nhyiaeso, Kumasi',
  'Ahodwo, Kumasi',
  'Tanokesie, Kumasi'
];

export const DEFAULT_DELIVERY_AREA = SAMPLE_DELIVERY_AREAS[0];
export const FALLBACK_DELIVERY_FEE_GHS = 12;
export const MAX_QUANTITY_PER_ITEM = 20;

/**
 * Local photographic assets are deliberately kept client-side so the sample
 * catalogue API remains unchanged. ProductVisual falls back to its original
 * themed artwork if an asset is unavailable or fails to decode.
 */
export const PRODUCT_IMAGE_MAP = {
  'ripe-plantain': '/images/products/ripe-plantain.jpg',
  'fresh-tomatoes': '/images/products/fresh-tomatoes.jpg',
  'red-onions': '/images/products/red-onions.jpg',
  'fresh-cassava': '/images/products/fresh-cassava.jpg',
  'long-grain-rice': '/images/products/long-grain-rice.jpg',
  'maize-flour': '/images/products/maize-flour.jpg',
  'pure-palm-oil': '/images/products/pure-palm-oil.jpg',
  'farm-eggs': '/images/products/farm-eggs.jpg',
  'milo-drink': '/images/products/milo-drink.jpg',
  'table-water': '/images/products/table-water.jpg',
  'instant-noodles': '/images/products/instant-noodles.jpg',
  'laundry-soap': '/images/products/laundry-soap.jpg'
};

export const STOREFRONT_IMAGE_ASSETS = {
  hero: '/images/hero/grocery-basket.jpg',
  market: '/images/hero/grocery-market.jpg',
  produce: '/images/hero/fresh-produce.jpg'
};

export const CATEGORY_VISUALS = {
  'Fresh Produce': { emoji: '🥬', tint: '#FCE7F3' },
  Staples: { emoji: '🍚', tint: '#EFF6FF' },
  Pantry: { emoji: '🫙', tint: '#FFEDD5' },
  'Dairy & Eggs': { emoji: '🥚', tint: '#FEF3C7' },
  Beverages: { emoji: '🥤', tint: '#E0F2FE' },
  Household: { emoji: '🧼', tint: '#DCFCE7' }
};

export const CURATED_SECTIONS = {
  popular: [
    'ripe-plantain',
    'fresh-tomatoes',
    'farm-eggs',
    'long-grain-rice'
  ],
  offers: ['long-grain-rice', 'pure-palm-oil', 'farm-eggs', 'milo-drink'],
  recommended: ['red-onions', 'maize-flour', 'fresh-cassava', 'laundry-soap']
};

export const ORDER_STATUS_LABELS = {
  placed: 'Order placed',
  confirmed: 'Confirmed',
  packing: 'Packing',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled'
};

/** Ordered workflow stages shared by customer tracking and the operational dashboards. */
export const ORDER_STAGES = [
  { id: 'placed', title: 'Order placed', detail: 'Demo order created and stored in the prototype API.' },
  { id: 'confirmed', title: 'Confirmed', detail: 'Order accepted for fulfilment in the demo workspace.' },
  { id: 'packing', title: 'Packing', detail: 'Warehouse staff are picking and packing the basket.' },
  { id: 'out_for_delivery', title: 'Out for delivery', detail: 'A demo rider has collected the verified bags.' },
  { id: 'delivered', title: 'Delivered', detail: 'Delivery or simulated customer pickup is complete.' }
];

export const STORAGE_KEYS = {
  cart: 'fasty.cart.v1',
  location: 'fasty.location.v1',
  recentOrders: 'fasty.recentOrders.v1',
  paymentRecoveryPrefix: 'fasty.paymentRecovery.v1'
};
