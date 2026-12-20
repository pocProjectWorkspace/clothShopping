import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { demoUuid } from '../src/db/demo-uuid';
import { createTestApp } from './app';

describe('POST /v1/cart/price', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(() => app.close());

  const api = () => request(app.getHttpServer());
  const kurtaM = demoUuid('prod-01-v2');
  const coordS = demoUuid('prod-10-v1');

  it('prices the bag on the server and matches the bag screen', async () => {
    const res = await api()
      .post('/v1/cart/price')
      .send({
        items: [
          { variantId: kurtaM, quantity: 1 },
          { variantId: coordS, quantity: 1 },
        ],
        couponCode: 'SAVE50',
      })
      .expect(200);
    expect(res.body.totals).toEqual({
      currency: 'INR',
      itemCount: 2,
      totalMrp: 229800,
      subtotal: 79800,
      productDiscount: 150000,
      couponDiscount: 5000,
      couponApplied: true,
      deliveryFee: 0,
      total: 74800,
      savings: 155000,
    });
    expect(res.body.coupon).toMatchObject({ code: 'SAVE50', applied: true });
    expect(res.body.lines).toHaveLength(2);
    expect(res.body.lines[0]).toMatchObject({
      variantId: kurtaM,
      productSlug: 'mustard-embroidered-cotton-kurta-set',
      title: 'Mustard embroidered cotton kurta set with dupatta',
      size: 'M',
      quantity: 1,
      unitPrice: 34900,
      unitMrp: 99900,
      lineTotal: 34900,
      image: { src: expect.any(String) },
    });
  });

  it('ignores any price the client sends', async () => {
    const res = await api()
      .post('/v1/cart/price')
      .send({ items: [{ variantId: kurtaM, quantity: 1, unitPrice: 1 }] })
      .expect(200);
    expect(res.body.lines[0].unitPrice).toBe(34900);
  });

  it('reports an unknown coupon without failing the request', async () => {
    const res = await api()
      .post('/v1/cart/price')
      .send({ items: [{ variantId: kurtaM, quantity: 1 }], couponCode: 'NOPE' })
      .expect(200);
    expect(res.body.coupon).toEqual({ code: 'NOPE', applied: false, reason: 'unknown' });
    expect(res.body.totals.couponDiscount).toBe(0);
  });

  it('reports a coupon under its minimum order', async () => {
    const res = await api()
      .post('/v1/cart/price')
      .send({ items: [{ variantId: kurtaM, quantity: 1 }], couponCode: 'save50' })
      .expect(200);
    expect(res.body.coupon).toEqual({
      code: 'SAVE50',
      applied: false,
      reason: 'below_min_order',
      minOrder: 49900,
    });
  });

  it('prices in AED with the UAE delivery rules', async () => {
    const res = await api()
      .post('/v1/cart/price')
      .set('X-Market', 'AE')
      .send({ items: [{ variantId: kurtaM, quantity: 1 }] })
      .expect(200);
    expect(res.body.totals).toMatchObject({ currency: 'AED', subtotal: 4900, deliveryFee: 1500 });
  });

  it('rejects a variant that is not sold in the market', async () => {
    const pinkSaree = demoUuid('prod-09-v1');
    await api()
      .post('/v1/cart/price')
      .send({ items: [{ variantId: pinkSaree, quantity: 1 }] })
      .expect(200);
    const res = await api()
      .post('/v1/cart/price')
      .set('X-Market', 'AE')
      .send({ items: [{ variantId: pinkSaree, quantity: 1 }] })
      .expect(422);
    expect(res.body.unavailable).toEqual([pinkSaree]);
  });

  it('rejects an unknown variant', async () => {
    const res = await api()
      .post('/v1/cart/price')
      .send({ items: [{ variantId: 'nope', quantity: 1 }] })
      .expect(422);
    expect(res.body.unavailable).toEqual(['nope']);
  });

  it('returns 400 for a malformed body', async () => {
    const res = await api()
      .post('/v1/cart/price')
      .send({ items: [{ variantId: kurtaM, quantity: 0 }] })
      .expect(400);
    expect(res.body.issues[0].path).toEqual(['items', 0, 'quantity']);
    await api().post('/v1/cart/price').send({}).expect(400);
  });

  it('prices an empty bag as zero', async () => {
    const res = await api().post('/v1/cart/price').send({ items: [] }).expect(200);
    expect(res.body.totals.total).toBe(0);
    expect(res.body.lines).toEqual([]);
  });
});
