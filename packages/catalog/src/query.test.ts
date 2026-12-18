import { describe, expect, it } from 'vitest';

import { demoCategories, demoProducts } from './demo/index.js';
import { fromPrice, queryProducts } from './query.js';

describe('fromPrice', () => {
  it('returns the lowest variant price in the market with its MRP and discount', () => {
    const kurta = demoProducts.find((p) => p.slug === 'mustard-embroidered-cotton-kurta-set');
    expect(kurta).toBeDefined();
    const price = fromPrice(kurta!, 'IN');
    expect(price).toEqual({ amount: 34900, mrp: 99900, currency: 'INR', discountPercent: 65 });
  });

  it('is null when the product is not sold in the market', () => {
    const offInAe = demoProducts.find((p) => !p.markets.AE.active);
    expect(offInAe).toBeDefined();
    expect(fromPrice(offInAe!, 'AE')).toBeNull();
  });
});

describe('queryProducts', () => {
  it('only returns products active in the market', () => {
    const ae = queryProducts(demoProducts, { market: 'AE', pageSize: 100 });
    expect(ae.total).toBeLessThan(demoProducts.length);
    expect(ae.items.every((p) => p.markets.AE.active)).toBe(true);
  });

  it('filters by category slug', () => {
    const sarees = demoCategories.find((c) => c.slug === 'sarees')!;
    const result = queryProducts(demoProducts, { market: 'IN', categorySlug: 'sarees' });
    expect(result.total).toBeGreaterThan(0);
    expect(result.items.every((p) => p.categoryId === sarees.id)).toBe(true);
  });

  it('searches titles and attributes case-insensitively', () => {
    const result = queryProducts(demoProducts, { market: 'IN', q: 'LINEN' });
    expect(result.total).toBeGreaterThan(0);
    for (const p of result.items) {
      const hay = `${p.title} ${Object.values(p.attributes).join(' ')}`.toLowerCase();
      expect(hay).toContain('linen');
    }
  });

  it('sorts by price ascending using the market price', () => {
    const result = queryProducts(demoProducts, { market: 'AE', sort: 'price_asc', pageSize: 100 });
    const prices = result.items.map((p) => fromPrice(p, 'AE')!.amount);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
  });

  it('sorts by discount descending', () => {
    const result = queryProducts(demoProducts, { market: 'IN', sort: 'discount', pageSize: 100 });
    const offs = result.items.map((p) => fromPrice(p, 'IN')!.discountPercent);
    expect(offs).toEqual([...offs].sort((a, b) => b - a));
  });

  it('defaults to popularity: most ratings first', () => {
    const result = queryProducts(demoProducts, { market: 'IN', pageSize: 100 });
    const counts = result.items.map((p) => p.ratingCount);
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
  });

  it('pages results and reports the total', () => {
    const page1 = queryProducts(demoProducts, { market: 'IN', page: 1, pageSize: 5 });
    const page2 = queryProducts(demoProducts, { market: 'IN', page: 2, pageSize: 5 });
    expect(page1.items).toHaveLength(5);
    expect(page2.items).toHaveLength(5);
    expect(page1.items.map((p) => p.id)).not.toEqual(page2.items.map((p) => p.id));
    expect(page1.total).toBe(page2.total);
    expect(page1.pageSize).toBe(5);
    expect(page2.page).toBe(2);
  });

  it('returns no items for an unknown category', () => {
    const result = queryProducts(demoProducts, { market: 'IN', categorySlug: 'nope' });
    expect(result.total).toBe(0);
    expect(result.items).toEqual([]);
  });
});
