import type { INestApplication } from '@nestjs/common';
import type { CouponView, MarketSettingsView, PricedCart } from '@kapda/catalog';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DRIZZLE } from '../src/db/db.module';
import type { Db } from '../src/db/db.module';
import { auditLog } from '../src/db/schema';
import { createTestApp } from './app';
import { staffSession } from './helpers';

/**
 * Phone series 99850. Owns the coupon codes starting `E2EFEES` and, briefly, the UAE market's
 * free-delivery threshold (nobody else asserts it); both are put back at the end.
 */
describe('coupons and fees (T5.9b, ADM-1)', () => {
  let app: INestApplication;
  let db: Db;
  let admin: Record<string, string>;
  let adminId: string;
  let warehouse: Record<string, string>;
  let aeVariant: string;
  let aeBefore: MarketSettingsView;
  const api = () => request(app.getHttpServer());
  const ae = { 'X-Market': 'AE' };

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DRIZZLE);
    admin = await staffSession(app, '+919985000001', 'admin');
    adminId = (await api().get('/v1/me').set(admin).expect(200)).body.id as string;
    warehouse = await staffSession(app, '+919985000002', 'warehouse');
    const list = (await api().get('/v1/products').set(ae).query({ pageSize: 1 }).expect(200))
      .body as { items: { slug: string }[] };
    const product = (await api().get(`/v1/products/${list.items[0]!.slug}`).set(ae).expect(200))
      .body as { variants: { id: string }[] };
    aeVariant = product.variants[0]!.id;
    aeBefore = (await api().get('/v1/admin/market').set(admin).set(ae).expect(200))
      .body as MarketSettingsView;
  });

  afterAll(async () => {
    await api()
      .patch('/v1/admin/market')
      .set(admin)
      .set(ae)
      .send({ freeDeliveryThreshold: aeBefore.freeDeliveryThreshold })
      .catch(() => undefined);
    await app.close();
  });

  it('shows the market’s fees to admins only, and a change prices the next cart', async () => {
    await api().get('/v1/admin/market').set(warehouse).expect(403);
    const india = (await api().get('/v1/admin/market').set(admin).expect(200))
      .body as MarketSettingsView;
    expect(india).toMatchObject({
      code: 'IN',
      currency: 'INR',
      deliveryFee: 4900,
      freeDeliveryThreshold: 49900,
      returnWindowDays: 7,
      codAvailable: true,
    });
    expect(Array.isArray(india.codExcludedLocations)).toBe(true);
    await api().patch('/v1/admin/market').set(admin).send({ deliveryFee: -1 }).expect(400);
    await api().patch('/v1/admin/market').set(admin).send({}).expect(400);

    const huge = 1_000_000_000;
    const updated = (
      await api()
        .patch('/v1/admin/market')
        .set(admin)
        .set(ae)
        .send({ freeDeliveryThreshold: huge })
        .expect(200)
    ).body as MarketSettingsView;
    expect(updated).toMatchObject({
      code: 'AE',
      freeDeliveryThreshold: huge,
      deliveryFee: aeBefore.deliveryFee,
    });
    const priced = (
      await api()
        .post('/v1/cart/price')
        .set(ae)
        .send({ items: [{ variantId: aeVariant, quantity: 1 }] })
        .expect(200)
    ).body as PricedCart;
    expect(priced.totals.deliveryFee).toBe(aeBefore.deliveryFee);

    await api()
      .patch('/v1/admin/market')
      .set(admin)
      .set(ae)
      .send({ freeDeliveryThreshold: aeBefore.freeDeliveryThreshold })
      .expect(200);
    const audit = await db
      .select()
      .from(auditLog)
      .where(
        and(
          eq(auditLog.entity, 'market'),
          eq(auditLog.entityId, 'AE'),
          eq(auditLog.actorId, adminId),
        ),
      );
    expect(audit.length).toBeGreaterThanOrEqual(2);
    expect(audit[0]!.action).toBe('market.update');
  });

  it('admins create, edit and switch coupons off, and shoppers feel it at once', async () => {
    await api().get('/v1/admin/coupons').set(warehouse).expect(403);
    const created = (
      await api()
        .post('/v1/admin/coupons')
        .set(admin)
        .send({ code: 'e2efees10', kind: 'percent', value: 10, maxDiscount: 5000, minOrder: 0 })
        .expect(201)
    ).body as CouponView;
    expect(created).toMatchObject({
      market: 'IN',
      code: 'E2EFEES10',
      kind: 'percent',
      value: 10,
      maxDiscount: 5000,
      active: true,
      uses: 0,
    });
    const dup = await api()
      .post('/v1/admin/coupons')
      .set(admin)
      .send({ code: 'E2EFEES10', kind: 'flat', value: 100 })
      .expect(409);
    expect(dup.body.reason).toBe('code_taken');
    await api()
      .post('/v1/admin/coupons')
      .set(admin)
      .send({ code: 'E2EFEES-BAD', kind: 'percent', value: 150 })
      .expect(400);

    const list = (await api().get('/v1/admin/coupons').set(admin).expect(200)).body as {
      items: CouponView[];
    };
    expect(list.items.some((c) => c.id === created.id)).toBe(true);
    const abroad = (await api().get('/v1/admin/coupons').set(admin).set(ae).expect(200)).body as {
      items: CouponView[];
    };
    expect(abroad.items.some((c) => c.id === created.id)).toBe(false);

    const inVariant = (
      (await api().get('/v1/products/mustard-embroidered-cotton-kurta-set').expect(200)).body as {
        variants: { id: string }[];
      }
    ).variants[0]!.id;
    const price = async (code: string) =>
      (
        await api()
          .post('/v1/cart/price')
          .send({ items: [{ variantId: inVariant, quantity: 1 }], couponCode: code })
          .expect(200)
      ).body as PricedCart;
    expect((await price('E2EFEES10')).coupon).toMatchObject({ code: 'E2EFEES10', applied: true });

    const off = (
      await api()
        .patch(`/v1/admin/coupons/${created.id}`)
        .set(admin)
        .send({ active: false })
        .expect(200)
    ).body as CouponView;
    expect(off.active).toBe(false);
    expect((await price('E2EFEES10')).coupon).toMatchObject({ applied: false, reason: 'unknown' });

    const expired = (
      await api()
        .patch(`/v1/admin/coupons/${created.id}`)
        .set(admin)
        .send({ active: true, endsAt: new Date(Date.now() - 60_000).toISOString() })
        .expect(200)
    ).body as CouponView;
    expect(expired.endsAt).not.toBeNull();
    expect((await price('E2EFEES10')).coupon).toMatchObject({ applied: false, reason: 'expired' });
    await api()
      .patch(`/v1/admin/coupons/${created.id}`)
      .set(admin)
      .set(ae)
      .send({ active: true })
      .expect(404);

    const audit = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.entity, 'coupon'), eq(auditLog.entityId, created.id)));
    expect(audit.map((a) => a.action)).toEqual(['coupon.create', 'coupon.update', 'coupon.update']);
  });
});
