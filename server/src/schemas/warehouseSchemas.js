import { z } from 'zod';

const orderParamSchema = z.object({ params: z.object({ orderNumber: z.string().trim().min(1).max(80) }) });
const productParam = z.object({ params: z.object({ productId: z.string().trim().min(1).max(120) }) });
const bagParamSchema = z.object({ params: z.object({ orderNumber: z.string().trim().min(1).max(80), bagId: z.string().trim().min(1).max(120) }) });

export const queueQuery = z.object({
  query: z.object({
    queue: z.enum(['all', 'incoming', 'picking', 'packing', 'dispatch', 'pickup']).optional().default('all'),
    search: z.string().trim().max(100).optional().default('')
  })
});
export const activityQuery = z.object({
  query: z.object({ orderNumber: z.string().optional(), limit: z.coerce.number().int().min(1).max(200).optional().default(100) })
});
export const orderParam = orderParamSchema;
export const claimParam = orderParamSchema;
export const pickParam = z.object({ params: z.object({ orderNumber: z.string().trim().min(1), productId: z.string().trim().min(1) }), body: z.object({ quantity: z.number().int().min(0).optional(), issueType: z.enum(['unavailable', 'damaged', 'short']).optional(), note: z.string().max(240).optional() }) });
export const bagParam = bagParamSchema;
export const assignBag = z.object({ params: bagParamSchema.shape.params, body: z.object({ productId: z.string().min(1), quantity: z.number().int().min(1) }) });
export const pickup = z.object({
  params: orderParamSchema.shape.params,
  body: z
    .object({
      verification: z.string().trim().min(1).max(120).optional(),
      pin: z.string().trim().min(1).max(120).optional()
    })
    .superRefine((body, ctx) => {
      if (!body.verification && !body.pin) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['verification'],
          message: 'Customer pickup PIN is required'
        });
      }
    })
});
export const inventoryQuery = z.object({ query: z.object({ search: z.string().trim().max(100).optional().default('') }) });
export const adjustInventory = z.object({ params: productParam.shape.params, body: z.object({ quantity: z.number().int(), reason: z.string().trim().min(1).max(80), note: z.string().max(240).optional() }) });
export const movements = productParam;
