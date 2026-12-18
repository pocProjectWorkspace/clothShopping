import { discountPercent } from './pricing.js';
import { markets } from './markets.js';
import type { Currency, MarketCode, Product } from './types.js';

export interface FromPrice {
  amount: number;
  mrp: number;
  currency: Currency;
  discountPercent: number;
}

export type ProductSort = 'popular' | 'price_asc' | 'price_desc' | 'discount' | 'rating' | 'new';

export interface ProductQuery {
  market: MarketCode;
  categorySlug?: string;
  q?: string;
  sort?: ProductSort;
  page?: number;
  pageSize?: number;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export const productSorts: readonly ProductSort[] = [
  'popular',
  'price_asc',
  'price_desc',
  'discount',
  'rating',
  'new',
];

/** Lowest variant price in the market, or null when the product is not sold there. */
export function fromPrice(product: Product, market: MarketCode): FromPrice | null {
  if (!product.markets[market].active || product.variants.length === 0) return null;
  let best = product.variants[0]!.prices[market];
  for (const v of product.variants) {
    const p = v.prices[market];
    if (p.amount < best.amount) best = p;
  }
  return {
    amount: best.amount,
    mrp: best.mrp,
    currency: markets[market].currency,
    discountPercent: discountPercent(best.amount, best.mrp),
  };
}

function matchesQuery(product: Product, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  const hay = [product.title, product.categorySlug, ...Object.values(product.attributes)]
    .join(' ')
    .toLowerCase();
  return needle.split(/\s+/).every((word) => hay.includes(word));
}

function comparator(sort: ProductSort, market: MarketCode): (a: Product, b: Product) => number {
  const price = (p: Product) => fromPrice(p, market)?.amount ?? 0;
  const off = (p: Product) => fromPrice(p, market)?.discountPercent ?? 0;
  switch (sort) {
    case 'price_asc':
      return (a, b) => price(a) - price(b);
    case 'price_desc':
      return (a, b) => price(b) - price(a);
    case 'discount':
      return (a, b) => off(b) - off(a);
    case 'rating':
      return (a, b) => b.rating - a.rating || b.ratingCount - a.ratingCount;
    case 'new':
      return (a, b) => b.createdAt.localeCompare(a.createdAt);
    case 'popular':
      return (a, b) => b.ratingCount - a.ratingCount;
  }
}

export function queryProducts(products: readonly Product[], query: ProductQuery): Page<Product> {
  const page = Math.max(1, Math.trunc(query.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Math.trunc(query.pageSize ?? 24)));
  const filtered = products.filter(
    (p) =>
      p.markets[query.market].active &&
      (query.categorySlug === undefined || p.categorySlug === query.categorySlug) &&
      (query.q === undefined || matchesQuery(p, query.q)),
  );
  const sorted = [...filtered].sort(comparator(query.sort ?? 'popular', query.market));
  const start = (page - 1) * pageSize;
  return { items: sorted.slice(start, start + pageSize), total: sorted.length, page, pageSize };
}
