import { demoProducts } from '@kapda/catalog';
import { describe, expect, it } from 'vitest';

import { toSearchDocument } from './search-document';

const kurta = demoProducts.find((p) => p.slug === 'mustard-embroidered-cotton-kurta-set')!;
const pinkSaree = demoProducts.find((p) => p.slug === 'pastel-pink-chiffon-saree-with-blouse')!;

describe('toSearchDocument', () => {
  it('projects a product into one document per market with the summary card and facet fields', () => {
    const doc = toSearchDocument(kurta, 'IN')!;
    expect(doc).toMatchObject({
      id: kurta.id,
      slug: kurta.slug,
      title: kurta.title,
      categorySlug: 'kurtis',
      colour: 'Mustard',
      fabric: 'Cotton',
      rating: kurta.rating,
      ratingCount: kurta.ratingCount,
      inStock: true,
      image: kurta.media[0],
    });
    expect(doc.sizes).toEqual(kurta.variants.map((v) => v.size));
    expect(doc.price).toEqual({
      amount: kurta.variants[0]!.prices.IN.amount,
      mrp: kurta.variants[0]!.prices.IN.mrp,
      currency: 'INR',
      discountPercent: expect.any(Number),
    });
    expect(doc.text).toContain(kurta.title);
    expect(doc.text).toContain('Cotton');
    expect(doc.suggest).toEqual([kurta.title, 'Kurtis']);
    expect(doc.createdAt).toBe(kurta.createdAt);
  });

  it('prices the AE document in fils', () => {
    expect(toSearchDocument(kurta, 'AE')!.price.currency).toBe('AED');
  });

  it('returns null for a market where the product is switched off', () => {
    expect(toSearchDocument(pinkSaree, 'AE')).toBeNull();
    expect(toSearchDocument(pinkSaree, 'IN')).not.toBeNull();
  });
});
