import { describe, expect, it } from 'vitest';

import { demoBanners, demoCategories, demoCoupons, demoProducts } from './index.js';
import { marketCodes, markets } from '../markets.js';

describe('demo catalogue', () => {
  it('has 8 categories with unique slugs', () => {
    expect(demoCategories).toHaveLength(8);
    expect(new Set(demoCategories.map((c) => c.slug)).size).toBe(8);
  });

  it('has at least 24 products with unique slugs and ids', () => {
    expect(demoProducts.length).toBeGreaterThanOrEqual(24);
    expect(new Set(demoProducts.map((p) => p.slug)).size).toBe(demoProducts.length);
    expect(new Set(demoProducts.map((p) => p.id)).size).toBe(demoProducts.length);
  });

  it('puts every product in a known category and gives every category a product', () => {
    const ids = new Set(demoCategories.map((c) => c.id));
    for (const p of demoProducts) expect(ids.has(p.categoryId)).toBe(true);
    for (const c of demoCategories) {
      expect(demoProducts.some((p) => p.categoryId === c.id)).toBe(true);
    }
  });

  it('gives every variant a unique SKU and a price at or below MRP in both markets', () => {
    const skus = demoProducts.flatMap((p) => p.variants.map((v) => v.sku));
    expect(new Set(skus).size).toBe(skus.length);
    for (const p of demoProducts) {
      expect(p.variants.length).toBeGreaterThan(0);
      for (const v of p.variants) {
        for (const m of marketCodes) {
          const price = v.prices[m];
          expect(Number.isInteger(price.amount)).toBe(true);
          expect(Number.isInteger(price.mrp)).toBe(true);
          expect(price.amount).toBeGreaterThan(0);
          expect(price.amount).toBeLessThanOrEqual(price.mrp);
        }
      }
    }
  });

  it('gives every product media with alt text and a rating between 1 and 5', () => {
    for (const p of demoProducts) {
      expect(p.media.length).toBeGreaterThan(0);
      for (const m of p.media) {
        expect(m.src).toMatch(/^\/demo\/.+\.svg$/);
        expect(m.alt.length).toBeGreaterThan(0);
      }
      expect(p.rating).toBeGreaterThanOrEqual(1);
      expect(p.rating).toBeLessThanOrEqual(5);
      expect(p.ratingCount).toBeGreaterThanOrEqual(0);
    }
  });

  it('switches at least one product off in the UAE but none off in India', () => {
    expect(demoProducts.some((p) => !p.markets.AE.active)).toBe(true);
    expect(demoProducts.every((p) => p.markets.IN.active)).toBe(true);
  });

  it('gives every market a default delivery location and delivery window', () => {
    for (const m of marketCodes) {
      expect(markets[m].defaultLocation.length).toBeGreaterThan(0);
      expect(markets[m].deliveryDays.min).toBeLessThanOrEqual(markets[m].deliveryDays.max);
    }
  });

  it('ships a SAVE50 coupon for India and banners for both markets', () => {
    expect(demoCoupons.IN.some((c) => c.code === 'SAVE50')).toBe(true);
    for (const m of marketCodes) expect(demoBanners[m].length).toBeGreaterThan(0);
  });
});
