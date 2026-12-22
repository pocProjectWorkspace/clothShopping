import { isMarketCode } from '@kapda/catalog';
import { z } from 'zod';

const slug = z
  .string()
  .trim()
  .min(2)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Lowercase words joined by hyphens');
const attributes = z
  .record(z.string().trim().min(1).max(40), z.string().trim().max(120))
  .refine((a) => Object.keys(a).length <= 30, 'At most 30 attributes');

export const CreateProductBodySchema = z.object({
  slug,
  title: z.string().trim().min(2).max(140),
  description: z.string().trim().max(5000).default(''),
  categoryId: z.string().uuid(),
  attributes: attributes.default({}),
  status: z.enum(['draft', 'live', 'archived']).default('draft'),
});
export type CreateProductBody = z.infer<typeof CreateProductBodySchema>;

export const PatchProductBodySchema = CreateProductBodySchema.partial().refine(
  (b) => Object.keys(b).length > 0,
  'Nothing to change',
);
export type PatchProductBody = z.infer<typeof PatchProductBodySchema>;

export const MarketSettingsBodySchema = z.object({
  active: z.boolean(),
  freeDelivery: z.boolean().default(false),
  codAvailable: z.boolean().default(true),
});
export type MarketSettingsBody = z.infer<typeof MarketSettingsBodySchema>;

export const CreateVariantBodySchema = z.object({
  sku: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .regex(/^[A-Za-z0-9._-]+$/, 'Letters, digits, dots, dashes and underscores'),
  size: z.string().trim().min(1).max(20),
  colour: z.string().trim().min(1).max(40),
  weightG: z.number().int().min(0).max(50_000).default(0),
  barcode: z.string().trim().min(4).max(40).nullable().default(null),
  active: z.boolean().default(true),
  position: z.number().int().min(0).max(1000).default(0),
});
export type CreateVariantBody = z.infer<typeof CreateVariantBodySchema>;

export const PatchVariantBodySchema = CreateVariantBodySchema.partial().refine(
  (b) => Object.keys(b).length > 0,
  'Nothing to change',
);
export type PatchVariantBody = z.infer<typeof PatchVariantBodySchema>;

/** Minor units. The selling price never exceeds the MRP (the struck-through price). */
export const PriceBodySchema = z
  .object({
    price: z.number().int().min(0).max(100_000_000),
    mrp: z.number().int().min(0).max(100_000_000),
  })
  .refine((p) => p.price <= p.mrp, { path: ['price'], message: 'Price must not exceed MRP' });
export type PriceBody = z.infer<typeof PriceBodySchema>;

/** Every image of the product, once, in the order shoppers should see them. */
export const MediaOrderBodySchema = z.object({ ids: z.array(z.string().uuid()).min(1).max(50) });
export type MediaOrderBody = z.infer<typeof MediaOrderBodySchema>;

export const MarketParamSchema = z.string().refine(isMarketCode, 'Unknown market');

export const AdminListProductsQuerySchema = z.object({
  q: z.string().trim().min(1).max(100).optional(),
  status: z.enum(['draft', 'live', 'archived']).optional(),
  category: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type AdminListProductsQuery = z.infer<typeof AdminListProductsQuerySchema>;
