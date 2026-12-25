import { z } from 'zod';
import { ORDER_STATUSES } from '../config/admin.js';

/* ---------------------------------- products --------------------------------- */

const productImage = z.string().trim().max(500_000).refine((value) => {
  if (!value) return true;
  if (/^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=\s]+$/i.test(value)) return true;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}, 'Image must be an HTTP(S) URL or a supported PNG, JPEG or WebP upload');

const productFields = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z.string().trim().min(1).max(120).optional(),
  category: z.string().trim().min(1).max(60),
  unit: z.string().trim().min(1).max(40),
  priceGhs: z.number().min(0),
  stock: z.number().int().min(0).optional(),
  reserved: z.number().int().min(0).optional(),
  lowStockThreshold: z.number().int().min(0).optional(),
  emoji: z.string().optional(),
  accent: z.string().optional(),
  origin: z.string().optional(),
  description: z.string().optional(),
  image: productImage.optional(),
  shelfLocation: z.string().max(120).optional(),
  sku: z.string().optional(),
  barcode: z.string().optional(),
  isActive: z.boolean().optional()
});

export const productCreateSchema = z.object({ body: productFields });

export const productUpdateSchema = z.object({
  body: productFields
    .partial()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field is required'
    })
});

export const productIdParamSchema = z.object({
  params: z.object({ id: z.string().trim().min(1).max(120) })
});

export const productIdPatchSchema = z.object({
  params: z.object({ id: z.string().trim().min(1).max(120) }),
  body: productUpdateSchema.shape.body
});

export const productListQuerySchema = z.object({
  query: z.object({
    search: z.string().trim().min(1).max(100).optional(),
    category: z.string().trim().min(1).max(60).optional()
  })
});

/* ---------------------------------- inventory -------------------------------- */

export const inventoryAdjustSchema = z.object({
  body: z.object({
    quantity: z.number().int(),
    reason: z.string().trim().min(1).max(80),
    note: z.string().max(240).optional()
  })
});

export const inventoryAdjustRouteSchema = z.object({
  params: z.object({ productId: z.string().trim().min(1).max(120) }),
  body: inventoryAdjustSchema.shape.body
});

export const inventoryProductIdParamSchema = z.object({
  params: z.object({ productId: z.string().trim().min(1).max(120) })
});

export const inventoryListQuerySchema = z.object({
  query: z.object({
    search: z.string().trim().min(1).max(100).optional()
  })
});

/* ----------------------------------- orders --------------------------------- */

export const orderStatusUpdateSchema = z.object({
  body: z.object({ status: z.enum(ORDER_STATUSES) })
});

export const orderStatusPatchRouteSchema = z.object({
  params: z.object({ orderNumber: z.string().trim().min(1).max(60) }),
  body: orderStatusUpdateSchema.shape.body
});

export const orderNumberParamSchema = z.object({
  params: z.object({ orderNumber: z.string().trim().min(1).max(60) })
});

export const orderListQuerySchema = z.object({
  query: z.object({
    status: z.enum([...ORDER_STATUSES, 'all']).optional(),
    search: z.string().trim().min(1).max(100).optional(),
    customer: z.string().trim().min(1).max(100).optional()
  })
});

/* -------------------------------- promotions ------------------------------- */

const promotionCodeSchema = z.preprocess(
  (value) => {
    if (typeof value !== 'string') return value;
    const trimmed = value.trim().toUpperCase();
    return trimmed === '' ? undefined : trimmed;
  },
  z.string().regex(/^[A-Z0-9_-]+$/, 'Code may only contain A-Z, 0-9, _ and -').optional()
);

const promotionSemanticCheck = (data, ctx) => {
  if (data.discountType === 'coupon' && !data.code) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['code'], message: 'Coupon promotion requires a code' });
  }
  if (data.discountType === 'percentage' && data.value > 100) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['value'], message: 'Percentage discount cannot exceed 100' });
  }
  if (data.startDate instanceof Date && data.endDate instanceof Date && data.endDate < data.startDate) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['endDate'], message: 'End date must be on or after the start date' });
  }
};

const promotionFields = z.object({
  code: promotionCodeSchema,
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).default(''),
  discountType: z.enum(['fixed', 'percentage', 'coupon']),
  value: z.number().min(0),
  minOrderValueGhs: z.number().min(0).default(0),
  usageLimit: z.number().int().min(1).nullable().optional(),
  categories: z.array(z.string().trim().min(1)).default([]),
  productIds: z.array(z.string().trim().min(1)).default([]),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  isActive: z.boolean().default(false)
});

export const promotionCreateSchema = z.object({ body: promotionFields.superRefine(promotionSemanticCheck) });

const promotionUpdateFields = z
  .object({
    code: promotionCodeSchema,
    title: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(500).optional(),
    discountType: z.enum(['fixed', 'percentage', 'coupon']).optional(),
    value: z.number().min(0).optional(),
    minOrderValueGhs: z.number().min(0).optional(),
    usageLimit: z.number().int().min(1).nullable().optional(),
    categories: z.array(z.string().trim().min(1)).optional(),
    productIds: z.array(z.string().trim().min(1)).optional(),
    startDate: z.coerce.date().optional(),
    endDate: z.coerce.date().optional(),
    isActive: z.boolean().optional()
  })
  .refine((data) => Object.keys(data).length > 0, { message: 'At least one field is required' })
  .superRefine((data, ctx) => {
    if (data.discountType === 'coupon' && data.code === undefined) {
      // Code may be omitted on partial update when existing record already has one.
    }
    if (data.discountType === 'percentage' && typeof data.value === 'number' && data.value > 100) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['value'], message: 'Percentage discount cannot exceed 100' });
    }
    if (data.startDate instanceof Date && data.endDate instanceof Date && data.endDate < data.startDate) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['endDate'], message: 'End date must be on or after the start date' });
    }
  });

export const promotionUpdateSchema = z.object({ body: promotionUpdateFields });

export const promotionIdParamSchema = z.object({
  params: z.object({ id: z.string().trim().min(1).max(120) })
});

export const promotionIdPatchSchema = z.object({
  params: z.object({ id: z.string().trim().min(1).max(120) }),
  body: promotionUpdateSchema.shape.body
});

/* --------------------------------- banners --------------------------------- */

const bannerDestinationSchema = z.preprocess(
  (value) => (typeof value === 'string' ? value.trim() : value),
  z.string().max(200).default('').superRefine((value, ctx) => {
    if (!value) return;
    if (value.startsWith('/')) {
      if (value.startsWith('//')) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Destination must be a valid internal path or https URL' });
      }
      return;
    }
    try {
      const url = new URL(value);
      if (!['http:', 'https:'].includes(url.protocol)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Destination must use http or https' });
      }
    } catch {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Destination must be a valid internal path or https URL' });
    }
  })
);

const DATA_IMAGE_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

const bannerImageSchema = z.preprocess(
  (value) => (typeof value === 'string' ? value.trim() : value),
  z.string().max(400_000, 'Image is too large').default('').superRefine((value, ctx) => {
    if (!value) return;
    if (value.startsWith('data:')) {
      if (!DATA_IMAGE_RE.test(value)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Uploaded image must be a PNG, JPEG or WebP data URL'
        });
      }
      return;
    }
    try {
      const url = new URL(value);
      if (!['http:', 'https:'].includes(url.protocol)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Image URL must start with http:// or https://' });
      }
    } catch {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Enter a valid image URL (http or https)' });
    }
  })
);

const bannerFields = z.object({
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).default(''),
  image: bannerImageSchema,
  ctaText: z.string().trim().max(80).default(''),
  destination: bannerDestinationSchema,
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  isActive: z.boolean().default(false),
  order: z.number().int().min(0).default(0)
}).superRefine((data, ctx) => {
  if (data.endDate < data.startDate) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['endDate'], message: 'End date must be on or after the start date' });
  }
});

export const bannerCreateSchema = z.object({ body: bannerFields });

const bannerUpdateFields = z
  .object({
    title: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(500).optional(),
    image: bannerImageSchema.optional(),
    ctaText: z.string().trim().max(80).optional(),
    destination: bannerDestinationSchema.optional(),
    startDate: z.coerce.date().optional(),
    endDate: z.coerce.date().optional(),
    isActive: z.boolean().optional(),
    order: z.number().int().min(0).optional()
  })
  .refine((data) => Object.keys(data).length > 0, { message: 'At least one field is required' })
  .superRefine((data, ctx) => {
    if (data.startDate instanceof Date && data.endDate instanceof Date && data.endDate < data.startDate) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['endDate'], message: 'End date must be on or after the start date' });
    }
  });

export const bannerUpdateSchema = z.object({ body: bannerUpdateFields });

export const bannerIdParamSchema = z.object({
  params: z.object({ id: z.string().trim().min(1).max(120) })
});

export const bannerIdPatchSchema = z.object({
  params: z.object({ id: z.string().trim().min(1).max(120) }),
  body: bannerUpdateSchema.shape.body
});

/* ---------------------------------- users ---------------------------------- */

export const userUpdateSchema = z.object({
  body: z.object({ isActive: z.boolean() })
});

export const userIdParamSchema = z.object({
  params: z.object({ id: z.string().trim().min(1).max(120) })
});

export const userIdPatchSchema = z.object({
  params: z.object({ id: z.string().trim().min(1).max(120) }),
  body: userUpdateSchema.shape.body
});

export const userListQuerySchema = z.object({
  query: z.object({
    search: z.string().trim().min(1).max(100).optional(),
    role: z.enum(['customer', 'admin', 'warehouse', 'rider', 'all']).optional()
  })
});

/* -------------------------------- settings --------------------------------- */

export const storeSettingsUpdateSchema = z.object({
  body: z
    .object({
      storeName: z.string().trim().min(1).max(60).optional(),
      currency: z.string().trim().min(1).max(10).optional(),
      deliveryFeeGhs: z.number().min(0).optional(),
      isOpen: z.boolean().optional()
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field is required'
    })
  });

const heroDestinationSchema = z.preprocess(
  (value) => (typeof value === 'string' ? value.trim() : value),
  z.string().max(200).refine((value) => {
    if (!value) return true;
    if (value.startsWith('/') && !value.startsWith('//')) return true;
    if (value.startsWith('#') && /^#[A-Za-z][A-Za-z0-9_-]*$/.test(value)) return true;
    try {
      const url = new URL(value);
      return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
      return false;
    }
  }, 'Destination must be an internal path, page anchor, or HTTP(S) URL')
);

const heroImageSchema = z.preprocess(
  (value) => (typeof value === 'string' ? value.trim() : value),
  z.string().max(400_000, 'Image is too large').refine((value) => {
    if (!value) return true;
    if (/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value)) return true;
    try {
      const url = new URL(value);
      return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
      return false;
    }
  }, 'Image must be an HTTP(S) URL or a supported PNG, JPEG or WebP upload')
);

export const heroUpdateSchema = z.object({
  body: z.object({
    badgeText: z.string().trim().max(120).optional(),
    headline: z.string().trim().min(1).max(160).optional(),
    highlightedHeadline: z.string().trim().max(160).optional(),
    description: z.string().trim().max(600).optional(),
    primaryButtonText: z.string().trim().max(80).optional(),
    primaryButtonDestination: heroDestinationSchema.optional(),
    secondaryButtonText: z.string().trim().max(80).optional(),
    secondaryButtonDestination: heroDestinationSchema.optional(),
    image: heroImageSchema.optional(),
    isActive: z.boolean().optional()
  }).refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field is required'
  })
});
