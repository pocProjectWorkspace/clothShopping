import type { INestApplication } from '@nestjs/common';
import { demoProducts } from '@kapda/catalog';
import type { CartView } from '@kapda/catalog';
import type Redis from 'ioredis';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { REDIS } from '../src/redis/redis.module';
import { createTestApp } from './app';
import { bearer, signIn } from './helpers';

const phone = (n: number) => `+9199300${String(n).padStart(5, '0')}`;

/** Variant ids of the demo catalogue, by product index and size. */
async function variantId(api: () => request.Test | request.Agent, slug: string, size: string) {
  const res = await (api() as request.Agent).get(`/v1/products/${slug}`).expect(200);
  const v = (res.body.variants as { id: string; size: string }[]).find((x) => x.size === size);
  if (!v) throw new Error(`no ${size} of ${slug}`);
  return v.id;
}

describe('server cart (T3.1a)', () => {
  let app: INestApplication;
  let redis: Redis;
  const api = () => request(app.getHttpServer());
  let kurtaM: string;
  let coordS: string;
  let aeOnlyOff: string;

  const logs = { lines: [] as string[] };
  beforeAll(async () => {
    app = await createTestApp({ logSink: logs });
    redis = app.get(REDIS);
    kurtaM = await variantId(api, 'mustard-embroidered-cotton-kurta-set', 'M');
    coordS = await variantId(api, 'lavender-linen-co-ord-set', 'S');
    // A product that is not sold in AE (two demo products are IN-only).
    const inOnly = demoProducts.find((p) => !p.markets.AE.active)!;
    aeOnlyOff = await variantId(api, inOnly.slug, inOnly.variants[0]!.size);
  });
  afterAll(async () => {
    // Surface any server-side error so a 500 in CI explains itself.
    for (const line of logs.lines) if (line.includes('"level":"error"')) console.error(line);
    await app.close();
  });

  it('needs a signed-in shopper', async () => {
    await api().get('/v1/cart').expect(401);
    await api().put(`/v1/cart/items/${kurtaM}`).send({ quantity: 1 }).expect(401);
    await api().post('/v1/cart/merge').send({ items: [] }).expect(401);
  });

  it('starts empty, then adds, changes, prices and removes lines', async () => {
    const s = await signIn(app, phone(1));
    const h = bearer(s.accessToken);

    const empty = (await api().get('/v1/cart').set(h).expect(200)).body as CartView;
    expect(empty.lines).toEqual([]);
    expect(empty.totals.itemCount).toBe(0);
    expect(empty.removed).toEqual([]);

    const added = (
      await api().put(`/v1/cart/items/${kurtaM}`).set(h).send({ quantity: 2 }).expect(200)
    ).body as CartView;
    expect(added.lines).toHaveLength(1);
    expect(added.lines[0]).toMatchObject({ variantId: kurtaM, quantity: 2 });
    expect(added.totals.itemCount).toBe(2);
    expect(added.totals.subtotal).toBe(added.lines[0]!.unitPrice * 2);

    const changed = (
      await api().put(`/v1/cart/items/${kurtaM}`).set(h).send({ quantity: 1 }).expect(200)
    ).body as CartView;
    expect(changed.lines[0]!.quantity).toBe(1);

    const two = (
      await api().put(`/v1/cart/items/${coordS}`).set(h).send({ quantity: 1 }).expect(200)
    ).body as CartView;
    expect(two.lines.map((l) => l.variantId)).toEqual([kurtaM, coordS]);

    const removed = (
      await api().put(`/v1/cart/items/${kurtaM}`).set(h).send({ quantity: 0 }).expect(200)
    ).body as CartView;
    expect(removed.lines.map((l) => l.variantId)).toEqual([coordS]);

    // The cart is the same on a plain read.
    const again = (await api().get('/v1/cart').set(h).expect(200)).body as CartView;
    expect(again.lines.map((l) => l.variantId)).toEqual([coordS]);
  });

  it('rejects an unknown variant, a bad quantity and a variant not sold in the market', async () => {
    const s = await signIn(app, phone(2));
    const h = bearer(s.accessToken);
    await api()
      .put('/v1/cart/items/00000000-0000-4000-8000-000000000000')
      .set(h)
      .send({ quantity: 1 })
      .expect(404);
    await api().put(`/v1/cart/items/${kurtaM}`).set(h).send({ quantity: 99 }).expect(400);
    await api().put(`/v1/cart/items/not-a-uuid`).set(h).send({ quantity: 1 }).expect(400);
    await api()
      .put(`/v1/cart/items/${aeOnlyOff}`)
      .set(h)
      .set('X-Market', 'AE')
      .send({ quantity: 1 })
      .expect(422);
  });

  it('applies and clears a coupon, priced by the shared rules', async () => {
    const s = await signIn(app, phone(3));
    const h = bearer(s.accessToken);
    await api().put(`/v1/cart/items/${kurtaM}`).set(h).send({ quantity: 2 }).expect(200);
    const withCoupon = (
      await api().put('/v1/cart/coupon').set(h).send({ code: 'save50' }).expect(200)
    ).body as CartView;
    expect(withCoupon.coupon).toMatchObject({ code: 'SAVE50', applied: true, discount: 5000 });
    expect(withCoupon.totals.couponDiscount).toBe(5000);

    const unknown = (await api().put('/v1/cart/coupon').set(h).send({ code: 'NOPE' }).expect(200))
      .body as CartView;
    expect(unknown.coupon).toEqual({ code: 'NOPE', applied: false, reason: 'unknown' });

    const cleared = (await api().put('/v1/cart/coupon').set(h).send({ code: null }).expect(200))
      .body as CartView;
    expect(cleared.coupon).toBeNull();
    expect(cleared.totals.couponDiscount).toBe(0);
  });

  it('merges the guest bag: quantities add up to the cap, unsold items are skipped', async () => {
    const s = await signIn(app, phone(4));
    const h = bearer(s.accessToken);
    await api().put(`/v1/cart/items/${kurtaM}`).set(h).send({ quantity: 9 }).expect(200);

    const merged = (
      await api()
        .post('/v1/cart/merge')
        .set(h)
        .set('X-Market', 'AE')
        .send({
          items: [
            { variantId: kurtaM, quantity: 3 },
            { variantId: coordS, quantity: 1 },
            { variantId: aeOnlyOff, quantity: 1 },
          ],
          couponCode: 'SAVE10',
        })
        .expect(200)
    ).body as CartView;
    const byId = new Map(merged.lines.map((l) => [l.variantId, l.quantity]));
    expect(byId.get(kurtaM)).toBe(10);
    expect(byId.get(coordS)).toBe(1);
    expect(byId.has(aeOnlyOff)).toBe(false);
    expect(merged.skipped).toEqual([aeOnlyOff]);
    expect(merged.coupon).toMatchObject({ code: 'SAVE10' });
    expect(merged.market).toBe('AE');

    // An empty guest bag changes nothing.
    const same = (await api().post('/v1/cart/merge').set(h).send({ items: [] }).expect(200))
      .body as CartView;
    expect(same.lines.map((l) => l.quantity)).toEqual([10, 1]);
  });

  it('merges one device bag only once, however many times the request is repeated', async () => {
    const s = await signIn(app, phone(7));
    const h = bearer(s.accessToken);
    const bagId = '7d1b9a1e-2c4f-4c7a-9b1e-5e2c3f4a5b6c';
    const body = { bagId, items: [{ variantId: kurtaM, quantity: 2 }] };
    const first = (await api().post('/v1/cart/merge').set(h).send(body).expect(200))
      .body as CartView;
    expect(first.lines[0]!.quantity).toBe(2);
    // The response was lost and the device tried again with the same bag.
    const again = (await api().post('/v1/cart/merge').set(h).send(body).expect(200))
      .body as CartView;
    expect(again.lines[0]!.quantity).toBe(2);
    // A different bag (new id) does add up.
    const other = { ...body, bagId: '0f0e0d0c-0b0a-4908-8706-050403020100' };
    const third = (await api().post('/v1/cart/merge').set(h).send(other).expect(200))
      .body as CartView;
    expect(third.lines[0]!.quantity).toBe(4);
  });

  it('keeps a Redis hot copy and falls back to Postgres when it is gone', async () => {
    const s = await signIn(app, phone(5));
    const h = bearer(s.accessToken);
    await api().put(`/v1/cart/items/${coordS}`).set(h).send({ quantity: 2 }).expect(200);
    const key = `cart:${s.user.id}`;
    expect(await redis.exists(key)).toBe(1);

    await redis.del(key);
    const fromDb = (await api().get('/v1/cart').set(h).expect(200)).body as CartView;
    expect(fromDb.lines).toEqual([expect.objectContaining({ variantId: coordS, quantity: 2 })]);
    expect(await redis.exists(key)).toBe(1);

    // Postgres is the source of truth: a stale hot copy never outlives a write.
    await api().put(`/v1/cart/items/${coordS}`).set(h).send({ quantity: 0 }).expect(200);
    const hot = JSON.parse((await redis.get(key))!) as { items: unknown[] };
    expect(hot.items).toEqual([]);
  });

  it('drops a line whose product stops being sold in the market and reports it', async () => {
    const s = await signIn(app, phone(6));
    const h = bearer(s.accessToken);
    await api().put(`/v1/cart/items/${aeOnlyOff}`).set(h).send({ quantity: 1 }).expect(200);
    await api().put(`/v1/cart/items/${kurtaM}`).set(h).send({ quantity: 1 }).expect(200);
    // The same account read in the other market: the IN-only line is not sold there.
    const ae = (await api().get('/v1/cart').set(h).set('X-Market', 'AE').expect(200))
      .body as CartView;
    expect(ae.removed).toEqual([aeOnlyOff]);
    expect(ae.lines.map((l) => l.variantId)).toEqual([kurtaM]);
  });
});
