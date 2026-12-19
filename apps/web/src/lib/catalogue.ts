import {
  demoBanners,
  demoCategories,
  demoCoupons,
  demoProducts,
  queryProducts,
} from '@kapda/catalog';
import type { Banner, Category, CouponRule, Page, Product, ProductQuery } from '@kapda/catalog';

import { marketCode } from './market';

/** Phase 0 reads demo data in-process. T2.9 replaces these with server-side API calls. */

export function listCategories(): Category[] {
  return [...demoCategories].sort((a, b) => a.position - b.position);
}

export function getCategory(slug: string): Category | null {
  return demoCategories.find((c) => c.slug === slug) ?? null;
}

export function listProducts(query: Omit<ProductQuery, 'market'>): Page<Product> {
  return queryProducts(demoProducts, { ...query, market: marketCode });
}

export function getProduct(slug: string): Product | null {
  const product = demoProducts.find((p) => p.slug === slug);
  return product && product.markets[marketCode].active ? product : null;
}

export function getProductsByIds(ids: readonly string[]): Product[] {
  return ids
    .map((id) => demoProducts.find((p) => p.id === id))
    .filter((p): p is Product => Boolean(p && p.markets[marketCode].active));
}

export function listBanners(): Banner[] {
  return demoBanners[marketCode];
}

export function findCoupon(code: string): CouponRule | null {
  const upper = code.trim().toUpperCase();
  return demoCoupons[marketCode].find((c) => c.code === upper) ?? null;
}

export function defaultCoupon(): CouponRule | null {
  return demoCoupons[marketCode][0] ?? null;
}
