import type { INestApplication } from '@nestjs/common';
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
