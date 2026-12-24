import { z } from 'zod';
import { ORDER_STATUSES } from '../config/admin.js';

/* ---------------------------------- products --------------------------------- */

const productFields = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z.string().trim().min(1).max(120).optional(),
  category: z.string().trim().min(1).max(60),
  unit: z.string().trim().min(1).max(40),
  priceGhs: z.number().min(0),
  stock: z.number().int().min(0).optional(),
  reserved: z.number().int().min(0).optional(),
  emoji: z.string().optional(),
  accent: z.string().optional(),
  origin: z.string().optional(),
  description: z.string().optional(),
  image: z.string().optional(),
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

const promotionSemanticCheck = (data, ctx) => {
  if (data.discountType === 'coupon' && !data.code) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['code'], message: 'Coupon promotion requires a code' });
  }
  if (data.discountType === 'percentage' && data.value > 100) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['value'], message: 'Percentage discount cannot exceed 100' });
  }
};

const promotionFields = z.object({
  code: z.string().trim().regex(/^[A-Z0-9_-]+$/, 'Code may only contain A-Z, 0-9, _ and -').optional(),
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).default(''),
  discountType: z.enum(['fixed', 'percentage', 'coupon']),
  value: z.number().min(0),
  minOrderValueGhs: z.number().min(0).default(0),
  categories: z.array(z.string()).default([]),
  productIds: z.array(z.string()).default([]),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  isActive: z.boolean().default(false)
});

export const promotionCreateSchema = z.object({ body: promotionFields.superRefine(promotionSemanticCheck) });

const promotionUpdateFields = z
  .object({
    code: z.string().trim().regex(/^[A-Z0-9_-]+$/, 'Code may only contain A-Z, 0-9, _ and -').optional(),
    title: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(500).optional(),
    discountType: z.enum(['fixed', 'percentage', 'coupon']).optional(),
    value: z.number().min(0).optional(),
    minOrderValueGhs: z.number().min(0).optional(),
    categories: z.array(z.string()).optional(),
    productIds: z.array(z.string()).optional(),
    startDate: z.coerce.date().optional(),
    endDate: z.coerce.date().optional(),
    isActive: z.boolean().optional()
  })
  .refine((data) => Object.keys(data).length > 0, { message: 'At least one field is required' })
  .superRefine(promotionSemanticCheck);

export const promotionUpdateSchema = z.object({ body: promotionUpdateFields });

export const promotionIdParamSchema = z.object({
  params: z.object({ id: z.string().trim().min(1).max(120) })
});

export const promotionIdPatchSchema = z.object({
  params: z.object({ id: z.string().trim().min(1).max(120) }),
  body: promotionUpdateSchema.shape.body
});

/* --------------------------------- banners --------------------------------- */

const bannerFields = z.object({
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).default(''),
  image: z.string().trim().max(500).default(''),
  ctaText: z.string().trim().max(80).default(''),
  destination: z.string().trim().max(200).default(''),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  isActive: z.boolean().default(false),
  order: z.number().int().min(0).default(0)
});

export const bannerCreateSchema = z.object({ body: bannerFields });

const bannerUpdateFields = z
  .object({
    title: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(500).optional(),
    image: z.string().trim().max(500).optional(),
    ctaText: z.string().trim().max(80).optional(),
    destination: z.string().trim().max(200).optional(),
    startDate: z.coerce.date().optional(),
    endDate: z.coerce.date().optional(),
    isActive: z.boolean().optional(),
    order: z.number().int().min(0).optional()
  })
  .refine((data) => Object.keys(data).length > 0, { message: 'At least one field is required' });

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
