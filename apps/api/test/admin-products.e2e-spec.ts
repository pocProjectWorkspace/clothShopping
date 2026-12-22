import type { INestApplication } from '@nestjs/common';
import { eq, inArray } from 'drizzle-orm';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DRIZZLE } from '../src/db/db.module';
import type { Db } from '../src/db/db.module';
import { auditLog, products, stockLevels, stockMovements, variants } from '../src/db/schema';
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
    if (productId) {
      // The import left stock rows behind the variants; clear them so the product row can go.
      const ids = (
        await db.select({ id: variants.id }).from(variants).where(eq(variants.productId, productId))
      ).map((v) => v.id);
      if (ids.length) {
        await db.delete(stockMovements).where(inArray(stockMovements.variantId, ids));
        await db.delete(stockLevels).where(inArray(stockLevels.variantId, ids));
      }
      await db.delete(products).where(eq(products.id, productId));
    }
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

  it('exports every variant as CSV and imports prices, new variants and stock, refusing a bad sheet whole', async () => {
    const csv = await api().get('/v1/admin/products/export.csv').set(staff).expect(200);
    expect(csv.headers['content-type']).toMatch(/^text\/csv/);
    expect(csv.headers['content-disposition']).toMatch(/attachment; filename="products-IN-/);
    const lines = csv.text.trimEnd().split('\r\n');
    expect(lines[0]).toBe(
      'sku,product_slug,product_title,size,colour,barcode,weight_g,active,price_IN,mrp_IN,price_AE,mrp_AE,stock_on_hand',
    );
    const mine = lines.find((l) => l.startsWith(`TK-${stamp}-M,`));
    expect(mine).toBe(
      `TK-${stamp}-M,${slug},Console tunic ${stamp},M,Indigo,,350,true,149900,199900,,,0`,
    );

    // A sheet with one bad row writes nothing: the good row's price stays as it was.
    const bad = await api()
      .post('/v1/admin/products/import')
      .set(staff)
      .set('Content-Type', 'text/csv')
      .send(
        [
          lines[0],
          `TK-${stamp}-M,${slug},,,,,,,129900,199900,,,`,
          `TK-${stamp}-L,${slug},,L,Indigo,,360,true,250000,199900,,,5`,
          `NOPE-1,no-such-product,,M,Red,,0,true,100,100,,,`,
        ].join('\n'),
      )
      .expect(400);
    expect(bad.body.errors).toEqual([
      { row: 3, column: 'price_IN', message: expect.stringMatching(/MRP/) },
      { row: 4, column: 'product_slug', message: expect.stringMatching(/No product/) },
    ]);
    const untouched = await api().get(`/v1/admin/products/${productId}`).set(staff).expect(200);
    expect(untouched.body.variants).toHaveLength(1);
    expect(untouched.body.variants[0].prices.IN.price).toBe(149900);

    const good = await api()
      .post('/v1/admin/products/import')
      .set(staff)
      .set('Content-Type', 'text/csv')
      .send(
        [
          lines[0],
          `TK-${stamp}-M,${slug},,,,,,,129900,199900,,,`,
          `TK-${stamp}-L,${slug},,L,Indigo,,360,true,159900,199900,1990,2490,5`,
        ].join('\n'),
      )
      .expect(200);
    expect(good.body).toEqual({
      rows: 2,
      variantsCreated: 1,
      variantsUpdated: 1,
      pricesSet: 3,
      stockAdjusted: 1,
      errors: [],
    });
    const after = await api().get(`/v1/admin/products/${productId}`).set(staff).expect(200);
    const bySku = Object.fromEntries(
      (after.body.variants as { sku: string; prices: Record<string, { price: number }> }[]).map(
        (v) => [v.sku, v],
      ),
    );
    expect(bySku[`TK-${stamp}-M`]!.prices['IN']!.price).toBe(129900);
    expect(bySku[`TK-${stamp}-L`]!.prices).toEqual({
      IN: { price: 159900, mrp: 199900 },
      AE: { price: 1990, mrp: 2490 },
    });

    const again = await api().get('/v1/admin/products/export.csv').set(staff).expect(200);
    expect(again.text).toContain(
      `TK-${stamp}-L,${slug},Console tunic ${stamp},L,Indigo,,360,true,159900,199900,1990,2490,5`,
    );
    const movements = await db
      .select()
      .from(stockMovements)
      .where(
        eq(stockMovements.variantId, (bySku[`TK-${stamp}-L`] as unknown as { id: string }).id),
      );
    expect(movements.map((m) => [m.type, m.qty, m.reason])).toEqual([['adjustment', 5, 'import']]);
    const audits = await db.select().from(auditLog).where(eq(auditLog.action, 'product.import'));
    expect(audits.length).toBeGreaterThan(0);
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
