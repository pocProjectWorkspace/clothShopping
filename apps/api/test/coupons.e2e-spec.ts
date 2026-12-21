import type { INestApplication } from '@nestjs/common';
import type { CartView, PricedCart } from '@kapda/catalog';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DRIZZLE } from '../src/db/db.module';
import type { Db } from '../src/db/db.module';
import { couponRedemptions, coupons } from '../src/db/schema';
import { OrdersService } from '../src/orders/orders.service';
import { createTestApp } from './app';
import { bearer, signIn } from './helpers';

const phone = (n: number) => `+9199200${String(n).padStart(5, '0')}`;
const DAY = 24 * 60 * 60 * 1000;

describe('coupons from the database (T3.2)', () => {
  let app: INestApplication;
  let db: Db;
  let kurtaM: string;
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DRIZZLE);
    const res = await api().get('/v1/products/mustard-embroidered-cotton-kurta-set').expect(200);
    kurtaM = (res.body.variants as { id: string; size: string }[]).find((v) => v.size === 'M')!.id;
    await db
      .insert(coupons)
      .values([
        {
          market: 'IN',
          code: 'TEN',
          kind: 'percent',
          value: 10,
          maxDiscount: 5000,
          minOrder: 0,
        },
        {
          market: 'IN',
          code: 'GONE',
          kind: 'flat',
          value: 100,
          endsAt: new Date(Date.now() - DAY),
        },
        {
          market: 'IN',
          code: 'SOON',
          kind: 'flat',
          value: 100,
          startsAt: new Date(Date.now() + DAY),
        },
        { market: 'IN', code: 'ONCE', kind: 'flat', value: 100, perUserLimit: 1 },
        { market: 'IN', code: 'RARE', kind: 'flat', value: 100, usageLimit: 1 },
      ])
      .onConflictDoNothing();
  });
  afterAll(() => app.close());

  /** A redemption belongs to an order, so make a minimal placed order to hang it on. */
  async function orderFor(userId: string): Promise<string> {
    const service = app.get(OrdersService);
    const order = await db.transaction((tx) =>
      service.insert(
        tx,
        {
          userId,
          market: 'IN',
          currency: 'INR',
          addressSnapshot: {
            name: 'A',
            phone: '+919992000001',
            line1: '1',
            city: 'C',
            region: 'R',
          },
          status: 'placed',
          paymentMethod: 'cod',
          totalMrp: 1000,
          productDiscount: 0,
          total: 1000,
        },
        [],
        userId,
      ),
    );
    return order.id;
  }

  const price = (couponCode: string, quantity = 2) =>
    api()
      .post('/v1/cart/price')
      .send({ items: [{ variantId: kurtaM, quantity }], couponCode })
      .expect(200)
      .then((r) => r.body as PricedCart);

  it('prices the seeded demo coupon from the table, case-insensitively', async () => {
    const cart = await price('save50');
    expect(cart.coupon).toEqual({ code: 'SAVE50', applied: true, discount: 5000 });
  });

  it('applies a percent coupon up to its cap', async () => {
    const cart = await price('TEN');
    const tenPercent = Math.floor(cart.totals.subtotal / 10);
    expect(cart.coupon).toEqual({
      code: 'TEN',
      applied: true,
      discount: Math.min(tenPercent, 5000),
    });
    expect(cart.totals.couponDiscount).toBe(Math.min(tenPercent, 5000));
  });

  it('reports expired codes, hides codes that have not started, and ignores other markets', async () => {
    expect((await price('GONE')).coupon).toEqual({
      code: 'GONE',
      applied: false,
      reason: 'expired',
    });
    expect((await price('SOON')).coupon).toEqual({
      code: 'SOON',
      applied: false,
      reason: 'unknown',
    });
    const ae = await api()
      .post('/v1/cart/price')
      .set('X-Market', 'AE')
      .send({ items: [{ variantId: kurtaM, quantity: 2 }], couponCode: 'TEN' })
      .expect(200);
    expect((ae.body as PricedCart).coupon).toEqual({
      code: 'TEN',
      applied: false,
      reason: 'unknown',
    });
  });

  it('enforces the per-user limit for a signed-in shopper and the total limit for everyone', async () => {
    const s = await signIn(app, phone(1));
    const h = bearer(s.accessToken);
    await api().put(`/v1/cart/items/${kurtaM}`).set(h).send({ quantity: 1 }).expect(200);

    const before = (await api().put('/v1/cart/coupon').set(h).send({ code: 'ONCE' }).expect(200))
      .body as CartView;
    expect(before.coupon).toMatchObject({ code: 'ONCE', applied: true });

    const [once] = await db
      .select({ id: coupons.id })
      .from(coupons)
      .where(eq(coupons.code, 'ONCE'));
    await db
      .insert(couponRedemptions)
      .values({ couponId: once!.id, userId: s.user.id, orderId: await orderFor(s.user.id) });
    const after = (await api().get('/v1/cart').set(h).expect(200)).body as CartView;
    expect(after.coupon).toEqual({ code: 'ONCE', applied: false, reason: 'limit_reached' });

    // Another shopper can still use ONCE; nobody can use RARE once its single use is spent.
    expect((await price('ONCE')).coupon).toMatchObject({ code: 'ONCE', applied: true });
    const [rare] = await db
      .select({ id: coupons.id })
      .from(coupons)
      .where(eq(coupons.code, 'RARE'));
    await db
      .insert(couponRedemptions)
      .values({ couponId: rare!.id, userId: s.user.id, orderId: await orderFor(s.user.id) });
    expect((await price('RARE')).coupon).toEqual({
      code: 'RARE',
      applied: false,
      reason: 'limit_reached',
    });
  });
});
