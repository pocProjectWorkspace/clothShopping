import type { INestApplication } from '@nestjs/common';
import { demoProducts } from '@kapda/catalog';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { FakeSmsProvider } from '../src/sms/fake-sms.provider';
import { createTestApp } from './app';

const phone = (n: number) => `+9199500${String(n).padStart(5, '0')}`;
let ipCounter = 0;
const freshIp = () => `10.5.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;

describe('wishlist (T2.6)', () => {
  let app: INestApplication;
  let sms: FakeSmsProvider;
  beforeAll(async () => {
    app = await createTestApp();
    sms = app.get(FakeSmsProvider);
  });
  afterAll(() => app.close());

  const api = () => request(app.getHttpServer());
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function signIn(to: string) {
    await api()
      .post('/v1/auth/otp')
      .set('X-Forwarded-For', freshIp())
      .send({ phone: to })
      .expect(200);
    const code = [...sms.sent]
      .reverse()
      .find((m) => m.to === to)!
      .body.match(/\b(\d{6})\b/)![1];
    const res = await api()
      .post('/v1/auth/verify')
      .set('X-Forwarded-For', freshIp())
      .send({ phone: to, code, client: 'mobile' })
      .expect(200);
    return res.body as { accessToken: string };
  }

  async function productId(slug: string): Promise<string> {
    const res = await api().get(`/v1/products/${slug}`).expect(200);
    return res.body.id as string;
  }

  it('replaces the set with PUT and lists product summaries priced in the request market', async () => {
    const s = await signIn(phone(1));
    const h = bearer(s.accessToken);
    const [a, b] = await Promise.all([
      productId(demoProducts[0]!.slug),
      productId(demoProducts[1]!.slug),
    ]);
    expect((await api().get('/v1/me/wishlist').set(h).expect(200)).body.items).toEqual([]);

    const put = await api()
      .put('/v1/me/wishlist')
      .set(h)
      .send({ productIds: [a, b] })
      .expect(200);
    expect(put.body.items.map((p: { id: string }) => p.id).sort()).toEqual([a, b].sort());
    expect(put.body.items[0]).toMatchObject({
      slug: expect.any(String),
      image: { src: expect.any(String) },
      price: { currency: 'INR' },
    });

    const ae = await api().get('/v1/me/wishlist').set(h).set('X-Market', 'AE').expect(200);
    expect(ae.body.items[0].price.currency).toBe('AED');

    const shrunk = await api()
      .put('/v1/me/wishlist')
      .set(h)
      .send({ productIds: [b] })
      .expect(200);
    expect(shrunk.body.items.map((p: { id: string }) => p.id)).toEqual([b]);
  });

  it('rejects unknown products and an unauthenticated caller', async () => {
    const s = await signIn(phone(2));
    const res = await api()
      .put('/v1/me/wishlist')
      .set(bearer(s.accessToken))
      .send({ productIds: ['00000000-0000-5000-8000-000000000000'] })
      .expect(400);
    expect(res.body.issues[0].path).toEqual(['productIds', 0]);
    await api()
      .put('/v1/me/wishlist')
      .set(bearer(s.accessToken))
      .send({ productIds: ['nope'] })
      .expect(400);
    await api().get('/v1/me/wishlist').expect(401);
  });

  it('leaves out a product that is switched off in the request market', async () => {
    const s = await signIn(phone(3));
    const h = bearer(s.accessToken);
    const offInAe = demoProducts.find((p) => !p.markets.AE.active)!;
    const id = await productId(offInAe.slug);
    const put = await api()
      .put('/v1/me/wishlist')
      .set(h)
      .send({ productIds: [id] })
      .expect(200);
    expect(put.body.items).toHaveLength(1);
    const ae = await api().get('/v1/me/wishlist').set(h).set('X-Market', 'AE').expect(200);
    expect(ae.body.items).toEqual([]);
  });
});
