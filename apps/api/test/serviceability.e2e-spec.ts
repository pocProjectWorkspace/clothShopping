import type { INestApplication } from '@nestjs/common';
import { markets } from '@kapda/catalog';
import type { ServiceabilityView } from '@kapda/catalog';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { FakeCourierProvider } from '../src/courier/fake-courier.provider';
import { createTestApp } from './app';
import { freshIp } from './helpers';

const today = () => new Date().toISOString().slice(0, 10);

describe('GET /v1/serviceability (T3.3)', () => {
  let app: INestApplication;
  let courier: FakeCourierProvider;
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    courier = app.get(FakeCourierProvider);
  });
  afterAll(() => app.close());

  it('answers for a PIN code in India with a delivery window from the courier lead time', async () => {
    const res = await api()
      .get('/v1/serviceability?postal=560001')
      .set('X-Forwarded-For', freshIp(11))
      .expect(200);
    const body = res.body as ServiceabilityView;
    expect(body).toMatchObject({
      market: 'IN',
      location: { postal: '560001' },
      serviceable: true,
      codAvailable: true,
      courier: 'fake',
    });
    expect(body.etaDays).toEqual(markets.IN.deliveryDays);
    expect(body.deliveryWindow!.from > today()).toBe(true);
    expect(body.deliveryWindow!.to > body.deliveryWindow!.from).toBe(true);
  });

  it('rejects a malformed PIN and a region where the market uses PIN codes', async () => {
    await api().get('/v1/serviceability?postal=56').set('X-Forwarded-For', freshIp(11)).expect(400);
    await api()
      .get('/v1/serviceability?region=Karnataka')
      .set('X-Forwarded-For', freshIp(11))
      .expect(400);
    await api().get('/v1/serviceability').set('X-Forwarded-For', freshIp(11)).expect(400);
  });

  it('answers for an emirate in the UAE and rejects an unknown one', async () => {
    const res = await api()
      .get('/v1/serviceability?region=dubai')
      .set('X-Market', 'AE')
      .set('X-Forwarded-For', freshIp(11))
      .expect(200);
    expect(res.body).toMatchObject({
      market: 'AE',
      location: { region: 'Dubai' },
      serviceable: true,
      etaDays: markets.AE.deliveryDays,
    });
    await api()
      .get('/v1/serviceability?region=Muscat')
      .set('X-Market', 'AE')
      .set('X-Forwarded-For', freshIp(11))
      .expect(400);
  });

  it('says so when a place is not served or has no COD', async () => {
    const none = (
      await api()
        .get('/v1/serviceability?postal=110000')
        .set('X-Forwarded-For', freshIp(11))
        .expect(200)
    ).body as ServiceabilityView;
    expect(none).toMatchObject({
      serviceable: false,
      codAvailable: false,
      etaDays: null,
      deliveryWindow: null,
    });
    const noCod = (
      await api()
        .get('/v1/serviceability?postal=560009')
        .set('X-Forwarded-For', freshIp(11))
        .expect(200)
    ).body as ServiceabilityView;
    expect(noCod).toMatchObject({ serviceable: true, codAvailable: false });
  });

  it('caches the courier answer in Redis so repeats do not call the partner', async () => {
    const before = courier.calls.length;
    await api()
      .get('/v1/serviceability?postal=400001')
      .set('X-Forwarded-For', freshIp(11))
      .expect(200);
    await api()
      .get('/v1/serviceability?postal=400001')
      .set('X-Forwarded-For', freshIp(11))
      .expect(200);
    await api()
      .get('/v1/serviceability?postal=400001')
      .set('X-Forwarded-For', freshIp(11))
      .expect(200);
    expect(courier.calls.length - before).toBe(1);
  });

  it('rate-limits one client', async () => {
    const ip = freshIp(11);
    let limited = 0;
    for (let i = 0; i < 70; i++) {
      const res = await api()
        .get(`/v1/serviceability?postal=5600${String(10 + (i % 80)).padStart(2, '0')}`)
        .set('X-Forwarded-For', ip);
      if (res.status === 429) limited += 1;
    }
    expect(limited).toBeGreaterThan(0);
  });
});
