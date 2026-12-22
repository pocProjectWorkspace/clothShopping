import { z } from 'zod';

import { RETURN_KINDS, RETURN_REASONS } from '../../db/schema';

export const RequestReturnBodySchema = z.object({
  kind: z.enum(RETURN_KINDS),
  reason: z.enum(RETURN_REASONS),
  note: z.string().trim().max(500).optional(),
  /** Keys handed out by POST /orders/:id/returns/photos. */
  photos: z.array(z.string().min(1).max(220)).max(5).default([]),
  items: z
    .array(
      z.object({
        orderItemId: z.string().uuid(),
        quantity: z.number().int().min(1).max(50),
        replacementVariantId: z.string().uuid().optional(),
      }),
    )
    .min(1)
    .max(20),
});
export type RequestReturnBody = z.infer<typeof RequestReturnBodySchema>;
