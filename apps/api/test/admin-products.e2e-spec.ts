import type { INestApplication } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DRIZZLE } from '../src/db/db.module';
import type { Db } from '../src/db/db.module';
import { auditLog, products } from '../src/db/schema';
import { createTestApp } from './app';
import { staffSession } from './helpers';

/** Product writes for the console (T5.2a, ADM-1). Phone series 99720. */
describe('admin product management (T5.2a)', () => {
  let app: INestApplication;
  let db: Db;
  let staff: Record<string, string>;
  const api = () => request(app.getHttpServer());
  const stamp = Date.now().toString(36);
  const slug = `console-tunic-${stamp}`;
  let productId: string | undefined;

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DRIZZLE);
    staff = await staffSession(app, '+919972000001', 'catalogue');
  });
  afterAll(async () => {
    // Other suites count the seeded catalogue, so the product this suite made must not outlive it.
    if (productId) await db.delete(products).where(eq(products.id, productId));
    await app.close();
  });

  it('creates a product with a variant and a price; shoppers see it only once it is live and on in their market', async () => {
    const categories = (await api().get('/v1/categories').expect(200)).body.items as {
      id: string;
    }[];
    const categoryId = categories[0]!.id;

    const created = await api()
      .post('/v1/admin/products')
      .set(staff)
      .send({ slug, title: `Console tunic ${stamp}`, categoryId, attributes: { fabric: 'cotton' } })
      .expect(201);
    const id = created.body.id as string;
    productId = id;
    expect(created.body).toMatchObject({ slug, status: 'draft', variants: [], markets: {} });

    const withVariant = await api()
      .post(`/v1/admin/products/${id}/variants`)
      .set(staff)
      .send({ sku: `TK-${stamp}-M`, size: 'M', colour: 'Indigo', weightG: 350 })
      .expect(201);
    const variantId = withVariant.body.variants[0].id as string;

    await api()
      .put(`/v1/admin/products/${id}/variants/${variantId}/prices/IN`)
      .set(staff)
      .send({ price: 149900, mrp: 199900 })
      .expect(200);
    await api()
      .put(`/v1/admin/products/${id}/markets/IN`)
      .set(staff)
      .send({ active: true, freeDelivery: false, codAvailable: true })
      .expect(200);

    // Still a draft: not in the shopper catalogue. And it cannot go live without an image.
    await api().get(`/v1/products/${slug}`).expect(404);
    const noImage = await api()
      .patch(`/v1/admin/products/${id}`)
      .set(staff)
      .send({ status: 'live' })
      .expect(409);
    expect(noImage.body.message).toMatch(/image/);

    const png = await sharp({
      create: { width: 1200, height: 1600, channels: 3, background: '#2b5d8a' },
    })
      .png()
      .toBuffer();
    const presign = await api()
      .post('/v1/admin/media/uploads')
      .set(staff)
      .send({ filename: 'kurta.png', contentType: 'image/png', sizeBytes: png.length })
      .expect(201);
    const url = new URL(presign.body.url);
    await api()
      .put(url.pathname + url.search)
      .set('Content-Type', 'image/png')
      .send(png)
      .expect(204);
    await api()
      .post(`/v1/admin/products/${id}/media`)
      .set(staff)
      .send({ key: presign.body.key, alt: 'Console tunic' })
      .expect(201);

    // Live for as short a time as possible: other suites count the seeded catalogue in parallel.
    const live = await api()
      .patch(`/v1/admin/products/${id}`)
      .set(staff)
      .send({ status: 'live' })
      .expect(200);
    const shopper = await api().get(`/v1/products/${slug}`).expect(200);
    // Not switched on in the UAE, so not visible there; and it cannot be switched on unpriced.
    await api().get(`/v1/products/${slug}`).set('X-Market', 'AE').expect(404);
    const unpriced = await api()
      .put(`/v1/admin/products/${id}/markets/AE`)
      .set(staff)
      .send({ active: true })
      .expect(409);
    await api()
      .patch(`/v1/admin/products/${id}`)
      .set(staff)
      .send({ status: 'archived' })
      .expect(200);

    expect(live.body.status).toBe('live');
    expect(live.body.variants[0].prices.IN).toEqual({ price: 149900, mrp: 199900 });
    expect(live.body.media).toHaveLength(1);
    expect(shopper.body.variants[0]).toMatchObject({
      sku: `TK-${stamp}-M`,
      price: { amount: 149900, mrp: 199900 },
    });
    expect(unpriced.body.message).toMatch(/AE/);
    await api().get(`/v1/products/${slug}`).expect(404);

    const listed = await api().get('/v1/admin/products').set(staff).query({ q: slug }).expect(200);
    expect(listed.body.total).toBe(1);
    expect(listed.body.items[0].id).toBe(id);

    const audits = await db.select().from(auditLog).where(eq(auditLog.entityId, id));
    expect(audits.map((a) => a.action).sort()).toEqual(
      [
        'product.create',
        'product.market',
        'product.media.attach',
        'product.update',
        'product.update',
        'variant.create',
        'variant.price',
      ].sort(),
    );
  });

  it("reorders a product's images and refuses an order that does not name every image once", async () => {
    const product = (await api().get(`/v1/admin/products/${productId}`).set(staff).expect(200))
      .body as { media: { id: string }[] };
    const png = await sharp({
      create: { width: 800, height: 1000, channels: 3, background: '#888' },
    })
      .png()
      .toBuffer();
    const presign = await api()
      .post('/v1/admin/media/uploads')
      .set(staff)
      .send({ filename: 'back.png', contentType: 'image/png', sizeBytes: png.length })
      .expect(201);
    const url = new URL(presign.body.url);
    await api()
      .put(url.pathname + url.search)
      .set('Content-Type', 'image/png')
      .send(png)
      .expect(204);
    const second = await api()
      .post(`/v1/admin/products/${productId}/media`)
      .set(staff)
      .send({ key: presign.body.key, alt: 'Back view' })
      .expect(201);
    const ids = [second.body.id as string, product.media[0]!.id];

    await api()
      .put(`/v1/admin/products/${productId}/media/order`)
      .set(staff)
      .send({ ids: [ids[0]] })
      .expect(400);
    const reordered = await api()
      .put(`/v1/admin/products/${productId}/media/order`)
      .set(staff)
      .send({ ids })
      .expect(200);
    expect(reordered.body.media.map((m: { id: string }) => m.id)).toEqual(ids);
    expect(reordered.body.media.map((m: { position: number }) => m.position)).toEqual([0, 1]);
  });

  it('refuses a price above the MRP, a duplicate slug and a non-catalogue role', async () => {
    const product = (
      await api().get('/v1/admin/products').set(staff).query({ q: slug }).expect(200)
    ).body.items[0] as { id: string; variants: { id: string }[] };
    const bad = await api()
      .put(`/v1/admin/products/${product.id}/variants/${product.variants[0]!.id}/prices/IN`)
      .set(staff)
      .send({ price: 200000, mrp: 199900 })
      .expect(400);
    expect(bad.body.issues[0].message).toMatch(/MRP/);

    const categoryId =
      product && (await api().get(`/v1/admin/products/${product.id}`).set(staff)).body.categoryId;
    await api()
      .post('/v1/admin/products')
      .set(staff)
      .send({ slug, title: 'Dup', categoryId })
      .expect(409);

    const support = await staffSession(app, '+919972000002', 'support');
    await api()
      .post('/v1/admin/products')
      .set(support)
      .send({ slug: 'x-y', title: 'Nope', categoryId })
      .expect(403);
  });
});
