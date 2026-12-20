import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { eq } from 'drizzle-orm';

import { DRIZZLE } from '../src/db/db.module';
import type { Db } from '../src/db/db.module';
import { demoUuid } from '../src/db/demo-uuid';
import { products } from '../src/db/schema';
import { createTestApp } from './app';

describe('catalogue', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(() => app.close());

  const api = () => request(app.getHttpServer());

  describe('GET /v1/categories', () => {
    it('lists the 8 categories in position order', async () => {
      const res = await api().get('/v1/categories').expect(200);
      expect(res.body.items).toHaveLength(8);
      expect(res.body.items[0]).toMatchObject({ slug: 'kurtis', name: 'Kurtis' });
      const positions = res.body.items.map((c: { position: number }) => c.position);
      expect(positions).toEqual([...positions].sort((a, b) => a - b));
    });
  });

  describe('GET /v1/products', () => {
    it('returns product summaries priced in INR by default', async () => {
      const res = await api().get('/v1/products').expect(200);
      expect(res.body.total).toBe(24);
      expect(res.body.items.length).toBeGreaterThan(0);
      const first = res.body.items[0];
      expect(first).toMatchObject({
        id: expect.any(String),
        slug: expect.any(String),
        title: expect.any(String),
        rating: expect.any(Number),
        ratingCount: expect.any(Number),
        image: { src: expect.any(String), alt: expect.any(String) },
        price: { amount: expect.any(Number), mrp: expect.any(Number), currency: 'INR' },
      });
      expect(first).not.toHaveProperty('variants');
    });

    it('prices in AED and hides products switched off there when X-Market is AE', async () => {
      const res = await api().get('/v1/products').set('X-Market', 'AE').expect(200);
      expect(res.body.total).toBe(22);
      expect(res.body.items[0].price.currency).toBe('AED');
    });

    it('rejects an unknown market', async () => {
      await api().get('/v1/products').set('X-Market', 'US').expect(400);
    });

    it('filters by category and searches', async () => {
      const sarees = await api().get('/v1/products?category=sarees').expect(200);
      expect(sarees.body.total).toBe(3);
      const linen = await api().get('/v1/products?q=linen').expect(200);
      expect(linen.body.total).toBeGreaterThan(0);
      for (const item of linen.body.items) expect(item.title.toLowerCase()).toContain('linen');
    });

    it('sorts and pages', async () => {
      const res = await api().get('/v1/products?sort=price_asc&page=2&pageSize=5').expect(200);
      expect(res.body.page).toBe(2);
      expect(res.body.pageSize).toBe(5);
      expect(res.body.items).toHaveLength(5);
      const prices = res.body.items.map((p: { price: { amount: number } }) => p.price.amount);
      expect(prices).toEqual([...prices].sort((a, b) => a - b));
    });

    it('returns 400 with issues for invalid query values', async () => {
      const res = await api().get('/v1/products?sort=cheapest&page=0').expect(400);
      expect(res.body.issues.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('GET /v1/products?ids=', () => {
    it('returns the asked products in the asked order, skipping unknown ones', async () => {
      const a = demoUuid('prod-03');
      const b = demoUuid('prod-01');
      const res = await api()
        .get(`/v1/products?ids=${a},${b},00000000-0000-4000-8000-000000000000`)
        .expect(200);
      expect(res.body.items.map((p: { id: string }) => p.id)).toEqual([a, b]);
      expect(res.body.total).toBe(2);
      expect(res.body.items[0].price.currency).toBe('INR');
    });

    it('leaves out products switched off in the request market and rejects bad ids', async () => {
      const pink = demoUuid('prod-09');
      const res = await api()
        .get(`/v1/products?ids=${pink},${demoUuid('prod-01')}`)
        .set('X-Market', 'AE')
        .expect(200);
      expect(res.body.items.map((p: { id: string }) => p.id)).toEqual([demoUuid('prod-01')]);
      await api().get('/v1/products?ids=not-a-uuid').expect(400);
    });
  });

  describe('GET /v1/products/:slug', () => {
    it('returns the full product with variants priced in the market', async () => {
      const res = await api().get('/v1/products/mustard-embroidered-cotton-kurta-set').expect(200);
      expect(res.body).toMatchObject({
        slug: 'mustard-embroidered-cotton-kurta-set',
        category: { slug: 'kurtis', name: 'Kurtis' },
        price: { amount: 34900, mrp: 99900, currency: 'INR', discountPercent: 65 },
        trueToSizePct: 82,
        delivery: { minDays: 3, maxDays: 5 },
        codAvailable: true,
        returnWindowDays: 7,
      });
      expect(res.body.variants).toHaveLength(5);
      expect(res.body.variants[0]).toMatchObject({
        id: expect.any(String),
        size: 'S',
        price: { amount: 34900, mrp: 99900, currency: 'INR' },
      });
      expect(res.body.sizeChart.columns).toContain('Bust');
      expect(res.body.coupon).toMatchObject({ code: 'SAVE50' });
    });

    it('is 404 for a product switched off in the market', async () => {
      await api()
        .get('/v1/products/pastel-pink-chiffon-saree-with-blouse')
        .set('X-Market', 'AE')
        .expect(404);
      await api().get('/v1/products/pastel-pink-chiffon-saree-with-blouse').expect(200);
    });

    it('is 404 for an unknown slug', async () => {
      await api().get('/v1/products/does-not-exist').expect(404);
    });

    it('hides a product that is not live from lookups and from carts', async () => {
      const db = app.get<Db>(DRIZZLE);
      const id = demoUuid('prod-24');
      const [row] = await db
        .select({ slug: products.slug })
        .from(products)
        .where(eq(products.id, id));
      await db.update(products).set({ status: 'archived' }).where(eq(products.id, id));
      try {
        await api().get(`/v1/products/${row!.slug}`).expect(404);
        const list = await api().get('/v1/products?pageSize=100').expect(200);
        expect(list.body.items.map((p: { id: string }) => p.id)).not.toContain(id);
        const cart = await api()
          .post('/v1/cart/price')
          .send({ items: [{ variantId: demoUuid('prod-24-v1'), quantity: 1 }] })
          .expect(422);
        expect(cart.body.unavailable).toEqual([demoUuid('prod-24-v1')]);
      } finally {
        await db.update(products).set({ status: 'live' }).where(eq(products.id, id));
      }
    });

    it('is invisible on the AE domain when switched off in AE (CAT-3)', async () => {
      await api()
        .get('/v1/products/pastel-pink-chiffon-saree-with-blouse')
        .set('Host', 'kapda.ae')
        .expect(404);
      const list = await api()
        .get('/v1/products?category=sarees')
        .set('Host', 'kapda.ae')
        .expect(200);
      expect(list.body.items.map((p: { slug: string }) => p.slug)).not.toContain(
        'pastel-pink-chiffon-saree-with-blouse',
      );
      await api()
        .get('/v1/products/pastel-pink-chiffon-saree-with-blouse')
        .set('Host', 'kapda.in')
        .expect(200);
    });
  });
});
