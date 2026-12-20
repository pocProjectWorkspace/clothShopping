import { productSorts } from '@kapda/catalog';
import { z } from 'zod';

/** `ids=a,b` or repeated; at most 50 product ids. Used by the wishlist and bag to load cards. */
const idList = z
  .union([z.string(), z.array(z.string())])
  .optional()
  .transform((v) => {
    const raw = v === undefined ? [] : Array.isArray(v) ? v : [v];
    return [
      ...new Set(
        raw
          .flatMap((s) => s.split(','))
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    ];
  })
  .pipe(z.array(z.string().uuid()).max(50));

export const ListProductsQuerySchema = z.object({
  ids: idList,
  category: z.string().trim().min(1).max(64).optional(),
  q: z.string().trim().min(1).max(100).optional(),
  sort: z.enum(productSorts as [string, ...string[]]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(24),
});

export type ListProductsQuery = z.infer<typeof ListProductsQuerySchema>;
