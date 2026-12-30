import { DEFAULT_THEME_ID } from '../../../shared/themePresets.js';

/**
 * Fictional sample data for the Kumasi evaluation prototype.
 * No real customer information, addresses, phone numbers, or payment data.
 */
export const SAMPLE_PRODUCTS = [
  {
    id: 'prd-plantain',
    slug: 'ripe-plantain',
    name: 'Ripe Plantain',
    category: 'Fresh Produce',
    unit: '1 bunch',
    priceGhs: 18.5,
    stock: 42,
    emoji: '🍌',
    accent: '#FEF3C7',
    origin: 'Bantama Market, Kumasi',
    description: 'Sweet, ripe plantains ideal for frying or roasting.'
  },
  {
    id: 'prd-tomatoes',
    slug: 'fresh-tomatoes',
    name: 'Fresh Tomatoes',
    category: 'Fresh Produce',
    unit: '1 kg',
    priceGhs: 16.0,
    stock: 60,
    emoji: '🍅',
    accent: '#FEE2E2',
    origin: 'Kumasi Central Market',
    description: 'Hand-picked red tomatoes for stews and salads.'
  },
  {
    id: 'prd-onions',
    slug: 'red-onions',
    name: 'Red Onions',
    category: 'Fresh Produce',
    unit: '1 kg',
    priceGhs: 14.5,
    stock: 55,
    emoji: '🧅',
    accent: '#F3E8FF',
    origin: 'Techiman supply, Kumasi depot',
    description: 'Crisp red onions, packed fresh.'
  },
  {
    id: 'prd-cassava',
    slug: 'fresh-cassava',
    name: 'Fresh Cassava',
    category: 'Fresh Produce',
    unit: '2 kg',
    priceGhs: 15.0,
    stock: 34,
    emoji: '🥔',
    accent: '#F5F5F4',
    origin: 'Asokore Mampong',
    description: 'Freshly harvested cassava roots for fufu and gari.'
  },
  {
    id: 'prd-rice',
    slug: 'long-grain-rice',
    name: 'Long Grain Rice',
    category: 'Staples',
    unit: '5 kg bag',
    priceGhs: 78.0,
    stock: 28,
    emoji: '🍚',
    accent: '#EFF6FF',
    origin: 'Kumasi wholesale depot',
    description: 'Aromatic long grain rice, great for jollof.'
  },
  {
    id: 'prd-maize',
    slug: 'maize-flour',
    name: 'Maize Flour',
    category: 'Staples',
    unit: '2 kg',
    priceGhs: 24.0,
    stock: 40,
    emoji: '🌽',
    accent: '#FEF9C3',
    origin: 'Kumasi Mills',
    description: 'Fine milled maize flour for tuwo and porridge.'
  },
  {
    id: 'prd-palmoil',
    slug: 'pure-palm-oil',
    name: 'Pure Palm Oil',
    category: 'Pantry',
    unit: '1 litre',
    priceGhs: 32.0,
    stock: 31,
    emoji: '🫙',
    accent: '#FFEDD5',
    origin: 'Kade, Eastern Region',
    description: 'Rich, unrefined red palm oil for everyday cooking.'
  },
  {
    id: 'prd-eggs',
    slug: 'farm-eggs',
    name: 'Farm Fresh Eggs',
    category: 'Dairy & Eggs',
    unit: '12 pieces',
    priceGhs: 28.5,
    stock: 25,
    emoji: '🥚',
    accent: '#FEF3C7',
    origin: 'Adansi Farms',
    description: 'Large brown eggs, carefully packed in a tray.'
  },
  {
    id: 'prd-milo',
    slug: 'milo-drink',
    name: 'Milo Chocolate Drink',
    category: 'Beverages',
    unit: '400 g tin',
    priceGhs: 36.0,
    stock: 22,
    emoji: '☕',
    accent: '#FCE7F3',
    origin: 'Kumasi distributor',
    description: 'Family favourite malt chocolate drink.'
  },
  {
    id: 'prd-water',
    slug: 'table-water',
    name: 'Table Water',
    category: 'Beverages',
    unit: 'Pack of 6',
    priceGhs: 18.0,
    stock: 80,
    emoji: '💧',
    accent: '#E0F2FE',
    origin: 'Kumasi bottling plant',
    description: 'Pure bottled water, chilled on request.'
  },
  {
    id: 'prd-indomie',
    slug: 'instant-noodles',
    name: 'Instant Noodles',
    category: 'Pantry',
    unit: 'Pack of 5',
    priceGhs: 25.0,
    stock: 65,
    emoji: '🍜',
    accent: '#FEE2E2',
    origin: 'Kumasi distributor',
    description: 'Quick, satisfying noodles for busy days.'
  },
  {
    id: 'prd-soap',
    slug: 'laundry-soap',
    name: 'Laundry Bar Soap',
    category: 'Household',
    unit: '2 bars',
    priceGhs: 17.5,
    stock: 48,
    emoji: '🧼',
    accent: '#DCFCE7',
    origin: 'Kumasi supplier',
    description: 'Gentle, effective everyday laundry soap.'
  }
];

export const SAMPLE_USERS = [
  {
    id: 'usr-admin',
    name: 'Ama Serwaa (Demo Admin)',
    email: 'admin.demo@fasty.example',
    role: 'admin',
    area: 'Adum, Kumasi',
    phone: '000-000-0000',
    isSample: true,
    isActive: true
  },
  {
    id: 'usr-customer',
    name: 'Kwame Mensah (Demo Customer)',
    email: 'customer.demo@fasty.example',
    role: 'customer',
    area: 'Bantama, Kumasi',
    phone: '000-000-0000',
    isSample: true,
    isActive: true
  },
  {
    id: 'usr-warehouse',
    name: 'Akosua Boateng (Demo Warehouse)',
    email: 'warehouse.demo@fasty.example',
    role: 'warehouse',
    area: 'Asokwa, Kumasi',
    phone: '000-000-0000',
    isSample: true,
    isActive: true
  },
  {
    id: 'usr-rider',
    name: 'Yaw Osei (Demo Rider)',
    email: 'rider.demo@fasty.example',
    role: 'rider',
    area: 'Suame, Kumasi',
    phone: '000-000-0000',
    isSample: true,
    isActive: true
  },
  {
    id: 'usr-rider-two',
    name: 'Ama Mensah (Second Demo Rider)',
    email: 'rider-two.demo@fasty.example',
    role: 'rider',
    area: 'Bantama, Kumasi',
    phone: '000-000-0000',
    isSample: true,
    isActive: true
  }
];

export const INITIAL_THEME = {
  key: 'active-theme',
  themeId: DEFAULT_THEME_ID,
  updatedBy: 'system'
};

export const SAMPLE_ORDERS = [];

const DAY_MS = 24 * 60 * 60 * 1000;
const isoOffsetFromNow = (offsetDays) => new Date(Date.now() + offsetDays * DAY_MS).toISOString();

/**
 * Sample promotions for the admin dashboard and storefront catalog.
 * Dates are relative to "now" so the storefront only lists active, non-expired records.
 */
export const SAMPLE_PROMOTIONS = [
  {
    id: 'promo-welcome10',
    code: 'WELCOME10',
    title: 'Welcome 10% Off',
    description: 'Ten percent off orders of GHS 50 or more.',
    discountType: 'percentage',
    value: 10,
    minOrderValueGhs: 50,
    usageCount: 0,
    categories: ['Staples'],
    productIds: [],
    startDate: isoOffsetFromNow(-1),
    endDate: isoOffsetFromNow(30),
    isActive: true
  },
  {
    id: 'promo-fasty24',
    code: 'FASTY24',
    title: 'Fasty Coupon',
    description: 'Use the FASTY24 coupon at checkout for GHS 15 off.',
    discountType: 'coupon',
    value: 15,
    minOrderValueGhs: 0,
    usageCount: 0,
    categories: [],
    productIds: [],
    startDate: isoOffsetFromNow(-1),
    endDate: isoOffsetFromNow(30),
    isActive: true
  },
  {
    id: 'promo-hidden5',
    code: 'HIDDEN5',
    title: 'Hidden Discount',
    description: 'This promotion is deactivated.',
    discountType: 'fixed',
    value: 5,
    minOrderValueGhs: 0,
    usageCount: 0,
    categories: [],
    productIds: [],
    startDate: isoOffsetFromNow(-1),
    endDate: isoOffsetFromNow(30),
    isActive: false
  }
];

export const SAMPLE_BANNERS = [
  {
    id: 'banner-market',
    title: 'Fresh from the market',
    description: 'Seasonal produce delivered to your door in Kumasi.',
    image: '',
    ctaText: 'Shop now',
    destination: '/shop',
    startDate: isoOffsetFromNow(-1),
    endDate: isoOffsetFromNow(30),
    isActive: true,
    order: 1
  },
  {
    id: 'banner-weekend',
    title: 'Weekend bundle',
    description: 'Weekend bundle promotion.',
    image: '',
    ctaText: 'View bundle',
    destination: '/shop',
    startDate: isoOffsetFromNow(-1),
    endDate: isoOffsetFromNow(30),
    isActive: false,
    order: 2
  }
];

export const SAMPLE_STORE_SETTINGS = [
  {
    key: 'store-settings',
    storeName: 'FASTY Prototype',
    currency: 'GHS',
    deliveryFeeGhs: 12,
    isOpen: true,
    hero: {
      badgeText: 'Kumasi launch · Interactive prototype',
      headline: 'Fresh groceries,',
      highlightedHeadline: 'moving at FASTY speed.',
      description: 'Explore a fictional Kumasi grocery catalogue, build your basket and place a simulated order. A clean, modern shopping experience built for the next stage of FASTY.',
      primaryButtonText: 'Shop groceries',
      primaryButtonDestination: '/shop',
      secondaryButtonText: 'How the demo works',
      secondaryButtonDestination: '#demo-flow',
      image: '',
      isActive: true
    }
  }
];
