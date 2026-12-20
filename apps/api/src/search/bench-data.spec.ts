import { describe, expect, it } from 'vitest';

import { benchQueries, syntheticDocuments } from './bench-data';

describe('synthetic benchmark catalogue', () => {
  it('produces the asked number of distinct, complete documents, the same every run', () => {
    const a = syntheticDocuments(500, 'IN', 7);
    const b = syntheticDocuments(500, 'IN', 7);
    expect(a).toEqual(b);
    expect(new Set(a.map((d) => d.id)).size).toBe(500);
    for (const d of a.slice(0, 50)) {
      expect(d.title.length).toBeGreaterThan(5);
      expect(d.sizes.length).toBeGreaterThan(0);
      expect(d.price.amount).toBeGreaterThan(0);
      expect(d.price.mrp).toBeGreaterThanOrEqual(d.price.amount);
      expect(d.price.currency).toBe('INR');
      expect(d.rating).toBeGreaterThanOrEqual(1);
      expect(d.rating).toBeLessThanOrEqual(5);
      expect(d.text).toContain(d.title);
    }
  });

  it('spreads documents over many categories, colours and fabrics so facets have work to do', () => {
    const docs = syntheticDocuments(2000, 'IN', 1);
    expect(new Set(docs.map((d) => d.categorySlug)).size).toBeGreaterThanOrEqual(8);
    expect(new Set(docs.map((d) => d.colour)).size).toBeGreaterThanOrEqual(10);
    expect(new Set(docs.map((d) => d.fabric)).size).toBeGreaterThanOrEqual(6);
  });

  it('mixes plain words, typos, filters and sorts into the query set', () => {
    const queries = benchQueries(300, 3);
    expect(queries).toHaveLength(300);
    expect(queries.some((q) => q.q && !q.category && !q.colour)).toBe(true);
    expect(queries.some((q) => q.sort !== undefined)).toBe(true);
    expect(queries.some((q) => q.priceMin !== undefined || q.priceMax !== undefined)).toBe(true);
    expect(queries.some((q) => q.sizes && q.sizes.length > 0)).toBe(true);
    expect(queries.some((q) => q.ratingMin !== undefined)).toBe(true);
    expect(benchQueries(300, 3)).toEqual(queries);
  });
});
