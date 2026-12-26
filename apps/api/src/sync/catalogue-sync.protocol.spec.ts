import { describe, expect, it } from 'vitest';

import {
  CatalogueSyncEnvelopeSchema,
  signCatalogueSync,
  verifyCatalogueSync,
} from './catalogue-sync.protocol';

const secret = 'catalogue-sync-unit-secret-0123456789abcdef';

const envelope = {
  version: 1,
  eventId: '01934a7e-0000-7000-8000-000000000001',
  emittedAt: '2026-12-26T10:00:00.000Z',
  source: 'IN',
  category: {
    id: '01934a7e-0000-7000-8000-00000000c001',
    parentId: null,
    slug: 'kurtas',
    name: 'Kurtas',
    attributeSet: ['fabric'],
    sizes: ['S', 'M'],
    sizeChart: null,
    image: '',
    hsnCode: null,
    position: 0,
  },
  product: {
    id: '01934a7e-0000-7000-8000-00000000a001',
    categoryId: '01934a7e-0000-7000-8000-00000000c001',
    slug: 'indigo-kurta',
    title: 'Indigo kurta',
    description: '',
    attributes: { fabric: 'cotton' },
    status: 'live',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-26T09:59:00.000Z',
  },
  media: [],
  variants: [
    {
      id: '01934a7e-0000-7000-8000-00000000b001',
      sku: 'KU-IND-M',
      size: 'M',
      colour: 'Indigo',
      weightG: 300,
      barcode: null,
      active: true,
      position: 0,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
  ],
};

describe('catalogue sync protocol', () => {
  it('signs the raw body with HMAC-SHA256 and verifies in constant time', () => {
    const raw = JSON.stringify(envelope);
    const signature = signCatalogueSync(secret, raw);
    expect(signature).toMatch(/^[0-9a-f]{64}$/);
    expect(verifyCatalogueSync(secret, raw, signature)).toBe(true);
    expect(verifyCatalogueSync(secret, raw + ' ', signature)).toBe(false);
    expect(verifyCatalogueSync(secret, raw, signature.replace(/.$/, 'x'))).toBe(false);
    expect(verifyCatalogueSync(secret, raw, undefined)).toBe(false);
    expect(verifyCatalogueSync(secret, raw, 'short')).toBe(false);
  });

  it('accepts a shared-catalogue envelope and nothing market-local', () => {
    expect(CatalogueSyncEnvelopeSchema.safeParse(envelope).success).toBe(true);
    const withPrice = {
      ...envelope,
      variants: [{ ...envelope.variants[0], prices: { AE: { price: 1, mrp: 1 } } }],
    };
    expect(CatalogueSyncEnvelopeSchema.safeParse(withPrice).success).toBe(false);
    const withMarkets = { ...envelope, product: { ...envelope.product, markets: {} } };
    expect(CatalogueSyncEnvelopeSchema.safeParse(withMarkets).success).toBe(false);
    const withRating = { ...envelope, product: { ...envelope.product, ratingAvg: '4.5' } };
    expect(CatalogueSyncEnvelopeSchema.safeParse(withRating).success).toBe(false);
  });
});
