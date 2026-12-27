import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestApp } from './app';
import { bearer, freshIp, signIn } from './helpers';

const phone = (n: number) => `+9199910${String(n).padStart(5, '0')}`;

/** Security headers and the checkout and search rate limits (T6.8a). Phone series 99910. */
describe('security (T6.8a)', () => {
  let app: INestApplication;
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp({
      config: (base) => ({
        ...base,
        rateLimits: { ...base.rateLimits, checkoutPerMinute: 2, searchPerMinute: 3 },
      }),
    });
  });
  afterAll(() => app.close());

  it('answers every response with the security headers and without the server banner', async () => {
    const res = await api().get('/v1/health').expect(200);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['content-security-policy']).toBe(
      "default-src 'none'; frame-ancestors 'none'",
    );
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['permissions-policy']).toContain('camera=()');
    // Outside production the API is reached over plain HTTP, so no HSTS there.
    expect(res.headers['strict-transport-security']).toBeUndefined();
    const missing = await api().get('/v1/no-such-route').expect(404);
    expect(missing.headers['x-content-type-options']).toBe('nosniff');
  });

  it('limits how often one shopper can place an order', async () => {
    const s = await signIn(app, phone(1));
    const h = { ...bearer(s.accessToken), 'X-Forwarded-For': freshIp(31) };
    const place = () =>
      api()
        .post('/v1/orders')
        .set(h)
        .set('Idempotency-Key', crypto.randomUUID())
        .send({ addressId: '00000000-0000-7000-8000-000000000000', paymentMethod: 'cod' });
    // Two attempts pass the limit (and fail later on the unknown address); the third is refused.
    expect((await place()).status).not.toBe(429);
    expect((await place()).status).not.toBe(429);
    const limited = await place().expect(429);
    expect(limited.headers['retry-after']).toBeDefined();
  });

  it('limits search by client address', async () => {
    const ip = freshIp(32);
    for (let i = 0; i < 3; i++) {
      await api().get('/v1/search?q=kurta').set('X-Forwarded-For', ip).expect(200);
    }
    await api().get('/v1/search?q=kurta').set('X-Forwarded-For', ip).expect(429);
    // Suggestions share the search budget.
    await api().get('/v1/search/suggest?q=ku').set('X-Forwarded-For', ip).expect(429);
    // Another client is unaffected.
    await api().get('/v1/search?q=kurta').set('X-Forwarded-For', freshIp(33)).expect(200);
  });
});
