import { productSorts } from '@kapda/catalog';
import { z } from 'zod';

/** `size=M&size=L` or `size=M,L`; trimmed, de-duplicated, at most 20 values. */
const multi = z
  .union([z.string(), z.array(z.string())])
  .optional()
  .transform((v) => {
    const raw = v === undefined ? [] : Array.isArray(v) ? v : [v];
    const values = raw
      .flatMap((s) => s.split(','))
      .map((s) => s.trim())
      .filter(Boolean);
    return [...new Set(values)];
  })
  .pipe(z.array(z.string().max(40)).max(20));

const keyword = z.string().trim().min(1).max(64).optional();

export const SearchQuerySchema = z
  .object({
    q: z.string().trim().min(1).max(100).optional(),
    category: keyword,
    size: multi,
    colour: keyword,
    fabric: keyword,
    priceMin: z.coerce.number().int().min(0).optional(),
    priceMax: z.coerce.number().int().min(0).optional(),
    ratingMin: z.coerce.number().min(0).max(5).optional(),
    sort: z.enum(productSorts as [string, ...string[]]).optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(24),
  })
  .refine((v) => v.priceMin === undefined || v.priceMax === undefined || v.priceMin <= v.priceMax, {
    path: ['priceMax'],
    message: 'priceMax must not be below priceMin',
  });

export type SearchQuery = z.infer<typeof SearchQuerySchema>;

export const SuggestQuerySchema = z.object({
  q: z.string().trim().min(1).max(60),
});

export type SuggestQuery = z.infer<typeof SuggestQuerySchema>;
