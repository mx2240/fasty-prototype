import { z } from 'zod';
export const deliveryQuery = z.object({ query: z.object({ status: z.string().optional().default('all') }) });
export const assign = z.object({
  params: z.object({ orderNumber: z.string().trim().min(1).max(80) }),
  body: z.object({ riderId: z.string().trim().min(1) })
});
