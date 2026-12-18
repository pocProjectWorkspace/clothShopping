import { productSorts } from '@kapda/catalog';
import { z } from 'zod';

export const ListProductsQuerySchema = z.object({
  category: z.string().trim().min(1).max(64).optional(),
  q: z.string().trim().min(1).max(100).optional(),
  sort: z.enum(productSorts as [string, ...string[]]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(24),
});

export type ListProductsQuery = z.infer<typeof ListProductsQuerySchema>;
