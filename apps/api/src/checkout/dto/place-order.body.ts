import { z } from 'zod';

export const PlaceOrderBodySchema = z.object({
  addressId: z.string().uuid(),
  paymentMethod: z.enum(['cod', 'online']),
});
export type PlaceOrderBody = z.infer<typeof PlaceOrderBodySchema>;

/** Sent as the Idempotency-Key header: a client-made id for one attempt to place an order. */
export const IdempotencyKeySchema = z.string().trim().min(8).max(64);
