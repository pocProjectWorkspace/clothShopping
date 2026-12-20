import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { SearchIndexer } from '../src/search/search-indexer';
import { createTestApp } from './app';

interface Card {
  id: string;
  slug: string;
  title: string;
  categorySlug: string;
  rating: number;
  ratingCount: number;
  image: { src: string; alt: string };
  price: { amount: number; mrp: number; currency: string; discountPercent: number };
}
interface Bucket {
  value: string;
  count: number;
}
interface SearchResponse {
  items: Card[];
  total: number;
  page: number;
  pageSize: number;
  facets: {
    sizes: Bucket[];
    colours: Bucket[];
    fabrics: Bucket[];
    price: { min: number; max: number; currency: string } | null;
    ratings: { min: number; count: number }[];
  };
}

describe('search API (T2.8b)', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createTestApp();
    await app.get(SearchIndexer).reindexAll();
  });
  afterAll(() => app.close());

  const api = () => request(app.getHttpServer());
  const search = async (qs: string, host = 'kapda.in') => {
    const res = await api().get(`/v1/search?${qs}`).set('Host', host).expect(200);
    return res.body as SearchResponse;
  };

  it('"kurta" finds kurtis too, as summary cards priced in the market currency', async () => {
    const res = await search('q=kurta');
    const slugs = res.items.map((i) => i.slug);
    expect(slugs).toContain('indigo-block-print-straight-kurti');
    expect(slugs).toContain('mustard-embroidered-cotton-kurta-set');
    expect(res.items[0]).toMatchObject({
      price: { currency: 'INR' },
      image: { src: expect.stringMatching(/^\//) },
    });
    expect(res.total).toBe(res.items.length);
  });

  it('tolerates a typo', async () => {
    const res = await search('q=kurat');
    expect(res.items.map((i) => i.slug)).toContain('mustard-embroidered-cotton-kurta-set');
  });

  it('returns facets for the result set and narrows both results and facets on a filter', async () => {
    const all = await search('category=kurtis');
    expect(all.total).toBeGreaterThan(1);
    expect(all.facets.sizes.map((b) => b.value)).toContain('M');
    expect(all.facets.price).toMatchObject({ currency: 'INR' });
    expect(all.facets.price!.min).toBeLessThanOrEqual(all.facets.price!.max);
    const colour = all.facets.colours.find((b) => b.count < all.total)!;
    expect(colour).toBeDefined();

    const narrowed = await search(`category=kurtis&colour=${encodeURIComponent(colour.value)}`);
    expect(narrowed.total).toBe(colour.count);
    expect(narrowed.facets.colours).toEqual([{ value: colour.value, count: colour.count }]);
    expect(narrowed.facets.sizes.length).toBeLessThanOrEqual(all.facets.sizes.length);
  });

  it('filters by price band and minimum rating, and sorts by price', async () => {
    const all = await search('sort=price_asc&pageSize=100');
    const amounts = all.items.map((i) => i.price.amount);
    expect([...amounts].sort((a, b) => a - b)).toEqual(amounts);
    const mid = amounts[Math.floor(amounts.length / 2)]!;
    const banded = await search(`priceMin=${mid}&priceMax=${amounts.at(-1)}&pageSize=100`);
    expect(banded.total).toBeGreaterThan(0);
    for (const i of banded.items) expect(i.price.amount).toBeGreaterThanOrEqual(mid);
    const rated = await search('ratingMin=4.5&pageSize=100');
    expect(rated.total).toBeGreaterThan(0);
    for (const i of rated.items) expect(i.rating).toBeGreaterThanOrEqual(4.5);
    expect(all.facets.ratings.map((r) => r.min)).toEqual([4, 3, 2]);
  });

  it('serves AE from its own index: AED prices and no products switched off there', async () => {
    const res = await search('q=saree&pageSize=100', 'kapda.ae');
    expect(res.items.length).toBeGreaterThan(0);
    expect(res.items.map((i) => i.slug)).not.toContain('pastel-pink-chiffon-saree-with-blouse');
    expect(res.items[0]!.price.currency).toBe('AED');
    expect(res.facets.price!.currency).toBe('AED');
    const inn = await search('q=saree&pageSize=100');
    expect(inn.items.map((i) => i.slug)).toContain('pastel-pink-chiffon-saree-with-blouse');
  });

  it('autocompletes products and categories from a prefix', async () => {
    const res = await api().get('/v1/search/suggest?q=kur').expect(200);
    expect(res.body.products.length).toBeGreaterThan(0);
    for (const p of res.body.products) expect(p.title).toMatch(/kurt/i);
    expect(res.body.products[0]).toEqual({
      slug: expect.any(String),
      title: expect.any(String),
    });
    expect(res.body.categories).toContainEqual({ slug: 'kurtis', name: expect.any(String) });
  });

  it('validates its inputs', async () => {
    await api().get('/v1/search?pageSize=1000').expect(400);
    await api().get('/v1/search?ratingMin=9').expect(400);
    await api().get('/v1/search?priceMin=-1').expect(400);
    await api().get('/v1/search/suggest').expect(400);
    await api().get('/v1/search/suggest?q=k').expect(200);
  });
});
