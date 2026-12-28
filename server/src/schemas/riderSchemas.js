import { z } from 'zod';

export const assignedQuery = z.object({
  query: z.object({
    status: z.enum(['all', 'assigned', 'collected', 'out_for_delivery', 'delivered', 'issue']).optional().default('all')
  })
});
export const orderParam = z.object({ params: z.object({ orderNumber: z.string().trim().min(1).max(80) }) });
export const claim = z.object({ params: orderParam.shape.params });
export const collect = z.object({
  params: orderParam.shape.params,
  body: z.object({
    bagIds: z.array(z.string().trim().min(1)).min(1),
    qrReference: z.string().trim().min(1).max(200).optional()
  })
});
export const qrVerification = z.object({
  params: orderParam.shape.params,
  body: z.object({ reference: z.string().trim().min(1).max(200) })
});
export const deliver = z.object({
  params: orderParam.shape.params,
  body: z.object({ pin: z.string().trim().regex(/^\d{6}$/, 'Enter the six-digit simulated PIN') })
});
export const issue = z.object({
  params: orderParam.shape.params,
  body: z.object({
    issueType: z.enum(['customer_unavailable', 'incorrect_address', 'customer_requested_cancellation', 'delivery_delay', 'other']),
    note: z.string().trim().max(500).optional().default('')
  })
});
