import type {
  CategoryView,
  HomeView,
  PageView,
  ProductDetailView,
  ProductSort,
  ProductSummaryView,
  SearchResult,
} from '@kapda/catalog';
import { cacheLife } from 'next/cache';

import { apiFetch } from './api';

/**
 * Server-side reads of the kapda API, cached for a minute per argument set. The `catalogue`
 * profile expires under five minutes, so these never run at build time: pages render them at
 * request time inside <Suspense>, and `next build` needs no API.
 */

export interface ListQuery {
  category?: string;
  q?: string;
  sort?: ProductSort;
  page?: number;
  pageSize?: number;
}

export async function listCategories(): Promise<CategoryView[]> {
  'use cache';
  cacheLife('catalogue');
  const res = await apiFetch<{ items: CategoryView[] }>('/v1/categories');
  return res.items;
}

export async function getCategory(slug: string): Promise<CategoryView | null> {
  const categories = await listCategories();
  return categories.find((c) => c.slug === slug) ?? null;
}

/** Live home page content: banners and collections for this market (T5.9a). */
export async function getHome(): Promise<HomeView> {
  'use cache';
  cacheLife('catalogue');
  return apiFetch<HomeView>('/v1/home');
}

export async function listProducts(query: ListQuery): Promise<PageView<ProductSummaryView>> {
  'use cache';
  cacheLife('catalogue');
  return apiFetch<PageView<ProductSummaryView>>('/v1/products', { query: { ...query } });
}

export async function getProduct(slug: string): Promise<ProductDetailView | null> {
  'use cache';
  cacheLife('catalogue');
  return apiFetch<ProductDetailView>(`/v1/products/${encodeURIComponent(slug)}`, {
    nullOn404: true,
  });
}

export async function searchProducts(
  q: string,
  opts: { page?: number; pageSize?: number } = {},
): Promise<SearchResult> {
  'use cache';
  cacheLife('catalogue');
  return apiFetch<SearchResult>('/v1/search', { query: { q, ...opts } });
}
