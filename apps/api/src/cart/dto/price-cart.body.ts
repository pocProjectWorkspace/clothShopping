import { z } from 'zod';

/** Clients send variant ids and quantities only. Prices always come from the server. */
export const PriceCartBodySchema = z.object({
  items: z
    .array(
      z.object({
        variantId: z.string().trim().min(1).max(64),
        quantity: z.number().int().min(1).max(20),
      }),
    )
    .max(50),
  couponCode: z.string().trim().min(1).max(32).optional(),
});

export type PriceCartBody = z.infer<typeof PriceCartBodySchema>;
