import { z } from 'zod';

import { MAX_LINE_QUANTITY } from '../cart-merge';

export const CartVariantParamSchema = z.object({ variantId: z.string().uuid() });

/** 0 removes the line. */
export const SetCartItemBodySchema = z.object({
  quantity: z.number().int().min(0).max(MAX_LINE_QUANTITY),
});
export type SetCartItemBody = z.infer<typeof SetCartItemBodySchema>;

export const SetCartCouponBodySchema = z.object({
  code: z.string().trim().min(1).max(32).nullable(),
});
export type SetCartCouponBody = z.infer<typeof SetCartCouponBodySchema>;

/** The device bag, as the client stored it. Prices never travel. */
export const MergeCartBodySchema = z.object({
  /** Stable id of the device bag, so a repeated merge of the same bag is a no-op. */
  bagId: z.string().uuid().optional(),
  items: z
    .array(
      z.object({
        variantId: z.string().trim().min(1).max(64),
        quantity: z.number().int().min(0).max(MAX_LINE_QUANTITY),
      }),
    )
    .max(50),
  couponCode: z.string().trim().min(1).max(32).optional(),
});
export type MergeCartBody = z.infer<typeof MergeCartBodySchema>;
