import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestApp } from './app';

describe('market resolution (T1.5)', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(() => app.close());

  const api = () => request(app.getHttpServer());
  const currencyOf = (res: request.Response) => res.body.items[0].price.currency;

  it('defaults to the deployment market when nothing says otherwise', async () => {
    const res = await api().get('/v1/products?pageSize=1').expect(200);
    expect(currencyOf(res)).toBe('INR');
  });

  it('reads X-Market on localhost', async () => {
    const res = await api().get('/v1/products?pageSize=1').set('X-Market', 'ae').expect(200);
    expect(currencyOf(res)).toBe('AED');
  });

  it('resolves the market from the host, including subdomains and ports', async () => {
    const ae = await api().get('/v1/products?pageSize=1').set('Host', 'kapda.ae').expect(200);
    expect(currencyOf(ae)).toBe('AED');
    const api_in = await api()
      .get('/v1/products?pageSize=1')
      .set('Host', 'api.kapda.in:4000')
      .expect(200);
    expect(currencyOf(api_in)).toBe('INR');
  });

  it('lets the host win over a conflicting header', async () => {
    const res = await api()
      .get('/v1/products?pageSize=1')
      .set('Host', 'kapda.ae')
      .set('X-Market', 'IN')
      .expect(200);
    expect(currencyOf(res)).toBe('AED');
  });

  it('returns 400 for an unknown market header', async () => {
    const res = await api().get('/v1/products').set('X-Market', 'US').expect(400);
    expect(res.body.issues[0].path).toEqual(['X-Market']);
  });

  it('serves market rules from the markets table on the product page', async () => {
    const res = await api()
      .get('/v1/products/mustard-embroidered-cotton-kurta-set')
      .set('X-Market', 'AE')
      .expect(200);
    expect(res.body).toMatchObject({
      price: { currency: 'AED', amount: 4900 },
      delivery: { minDays: 2, maxDays: 4 },
      returnWindowDays: 7,
      coupon: { code: 'SAVE10' },
    });
  });

  it('does not need a market for the health check', async () => {
    await api().get('/v1/health').set('X-Market', 'US').expect(200);
  });
});
