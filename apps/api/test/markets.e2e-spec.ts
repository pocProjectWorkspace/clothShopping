import type { INestApplication } from '@nestjs/common';
import type { MarketView } from '@kapda/catalog';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DRIZZLE } from '../src/db/db.module';
import { seedMarkets } from '../src/db/seed';
import { MarketsRepository } from '../src/market/markets.repository';
import { createTestApp } from './app';

describe('markets table', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(() => app.close());

  it('GET /market tells shoppers the request market’s rules (T6.1a)', async () => {
    const api = request(app.getHttpServer());
    const india = (await api.get('/v1/market').expect(200)).body as MarketView;
    expect(india).toMatchObject({
      code: 'IN',
      name: 'India',
      currency: 'INR',
      dialCode: '+91',
      address: { regionLabel: 'State', areaRequired: false, postalCode: { required: true } },
      deliveryFee: 4900,
      freeDeliveryThreshold: 49900,
      returnWindowDays: 7,
      codAvailable: true,
      codMaxOrderValue: 1_000_000,
      deliveryDays: { min: 3, max: 5 },
      onlinePaymentMethods: ['upi', 'cards', 'netbanking', 'wallets', 'emi'],
    });
    expect(india.address.regions).toContain('Karnataka');
    const uae = (await api.get('/v1/market').set('X-Market', 'AE').expect(200)).body as MarketView;
    expect(uae).toMatchObject({
      code: 'AE',
      currency: 'AED',
      dialCode: '+971',
      address: { regionLabel: 'Emirate', areaRequired: true, postalCode: { required: false } },
      deliveryFee: 1500,
      onlinePaymentMethods: ['cards', 'apple_pay', 'google_pay'],
    });
    expect(uae.address.regions).toContain('Dubai');
    expect(Object.keys(uae)).not.toContain('codExcludedLocations');
  });

  it('is migrated from zero and seeded with IN and AE', async () => {
    const repo = app.get(MarketsRepository);
    const all = await repo.findAll();
    expect(all.map((m) => m.code).sort()).toEqual(['AE', 'IN']);
    const india = await repo.findByCode('IN');
    expect(india).toMatchObject({
      code: 'IN',
      currency: 'INR',
      taxKind: 'gst',
      deliveryFee: 4900,
      freeDeliveryThreshold: 49900,
      returnWindowDays: 7,
      active: true,
    });
    const uae = await repo.findByCode('AE');
    expect(uae).toMatchObject({ code: 'AE', currency: 'AED', taxKind: 'vat', deliveryFee: 1500 });
    expect(typeof uae!.deliveryFee).toBe('number');
  });

  it('returns null for an unknown market', async () => {
    const repo = app.get(MarketsRepository);
    expect(await repo.findByCode('US')).toBeNull();
  });

  it('seeding twice is idempotent', async () => {
    await seedMarkets(app.get(DRIZZLE));
    const all = await app.get(MarketsRepository).findAll();
    expect(all).toHaveLength(2);
  });
});
