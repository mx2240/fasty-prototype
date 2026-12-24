import { z } from 'zod';

export const cancellationDecision = z.object({
  params: z.object({ orderNumber: z.string().trim().min(1).max(80) }),
  body: z.object({
    decision: z.enum(['approve', 'reject']),
    note: z.string().trim().max(300).optional().default('')
  })
});
