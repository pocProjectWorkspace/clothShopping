import type { AddressInfo } from 'node:net';
import sharp from 'sharp';
import type { INestApplication } from '@nestjs/common';
import { and, eq, inArray, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DRIZZLE } from '../src/db/db.module';
import type { Db } from '../src/db/db.module';
import {
  catalogueSyncState,
  categories,
  productMarkets,
  productMedia,
  products,
  variantPrices,
  variants,
  webhookEvents,
} from '../src/db/schema';
import { uuidv7 } from '../src/db/uuid';
import { MEDIA_STORAGE } from '../src/media/media-storage';
import type { MediaStorage } from '../src/media/media-storage';
import { signCatalogueSync } from '../src/sync/catalogue-sync.protocol';
import type { CatalogueSyncEnvelope } from '../src/sync/catalogue-sync.protocol';
import { CatalogueSyncService } from '../src/sync/catalogue-sync.service';
import { createTestApp } from './app';
import { staffSession } from './helpers';

const secret = 'catalogue-sync-e2e-secret-0123456789abcdef';

/**
 * The India stack publishes catalogue changes to the UAE stack (T6.4a, T6.4b). Two apps share the test
 * database here: `target` receives envelopes, `source` publishes them. Phone series 99870.
 */
describe('catalogue sync (T6.4a)', () => {
  let target: INestApplication;
  let source: INestApplication;
  let db: Db;
  const stamp = Date.now().toString(36);
  const created: string[] = [];
  const eventIds: string[] = [];
  let categoryId: string;
  let category: typeof categories.$inferSelect;
  let port: number;

  beforeAll(async () => {
    // The media origin is the target itself: it serves the "source" objects in this test.
    const reserved = await createTestApp({
      config: (c) => ({
        ...c,
        catalogueSync: { role: 'target', secret, targetUrl: null, mediaOrigin: null },
      }),
    });
    await reserved.listen(0);
    port = (reserved.getHttpServer().address() as AddressInfo).port;
    await reserved.close();
    target = await createTestApp({
      config: (c) => ({
        ...c,
        catalogueSync: {
          role: 'target',
          secret,
          targetUrl: null,
          mediaOrigin: `http://127.0.0.1:${port}`,
        },
      }),
    });
    await target.listen(port);
    source = await createTestApp({
      config: (c) => ({
        ...c,
        catalogueSync: {
          role: 'source',
          secret,
          targetUrl: `http://127.0.0.1:${port}`,
          mediaOrigin: null,
        },
      }),
    });
    db = target.get(DRIZZLE);
    const cats = (await request(target.getHttpServer()).get('/v1/categories').expect(200)).body
      .items as { id: string }[];
    categoryId = cats[0]!.id;
    // Other suites read the seeded category, so envelopes echo it as it is.
    [category] = (await db.select().from(categories).where(eq(categories.id, categoryId))) as [
      typeof categories.$inferSelect,
    ];
  });

  afterAll(async () => {
    if (created.length) {
      await db.delete(catalogueSyncState).where(inArray(catalogueSyncState.productId, created));
      await db.delete(products).where(inArray(products.id, created));
    }
    if (created.length) {
      await db
        .delete(webhookEvents)
        .where(
          and(
            eq(webhookEvents.provider, 'catalogue_sync'),
            inArray(sql`${webhookEvents.payload}->'product'->>'id'`, created),
          ),
        );
    }
    if (eventIds.length) {
      await db
        .delete(webhookEvents)
        .where(
          and(
            eq(webhookEvents.provider, 'catalogue_sync'),
            inArray(webhookEvents.eventId, eventIds),
          ),
        );
    }
    await source.close();
    await target.close();
  });

  function envelope(
    productId: string,
    variantIds: string[],
    opts: { title?: string; emittedAt?: string } = {},
  ): CatalogueSyncEnvelope {
    const eventId = uuidv7();
    eventIds.push(eventId);
    const emittedAt = opts.emittedAt ?? new Date().toISOString();
    return {
      version: 1,
      eventId,
      emittedAt,
      source: 'IN',
      category: {
        id: category.id,
        parentId: category.parentId,
        slug: category.slug,
        name: category.name,
        attributeSet: category.attributeSet,
        sizes: category.sizes,
        sizeChart: category.sizeChart ?? null,
        image: category.image,
        hsnCode: category.hsnCode,
        position: category.position,
      },
      product: {
        id: productId,
        categoryId,
        slug: `synced-kurta-${stamp}`,
        title: opts.title ?? `Synced kurta ${stamp}`,
        description: 'Arrived from the India stack.',
        attributes: { fabric: 'cotton' },
        status: 'live',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: emittedAt,
      },
      media: [
        {
          id: uuidv7(),
          s3Key: `uploads/sync-${stamp}.jpg`,
          kind: 'image',
          position: 0,
          alt: 'Synced kurta',
          width: 1200,
          height: 1600,
          sources: [{ format: 'webp', width: 1080, key: `products/${productId}/sync-1080.webp` }],
          files: [
            { key: `uploads/sync-${stamp}.jpg`, url: 'https://cdn.example/uploads/sync.jpg' },
            {
              key: `products/${productId}/sync-1080.webp`,
              url: 'https://cdn.example/products/sync-1080.webp',
            },
          ],
        },
      ],
      variants: variantIds.map((id, i) => ({
        id,
        sku: `SYNC-${stamp}-${i}`,
        size: i === 0 ? 'S' : 'M',
        colour: 'Indigo',
        weightG: 300,
        barcode: null,
        active: true,
        position: i,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      })),
    };
  }

  function post(app: INestApplication, body: CatalogueSyncEnvelope, signature?: string) {
    const raw = JSON.stringify(body);
    return request(app.getHttpServer())
      .post('/v1/sync/catalogue')
      .set('Content-Type', 'application/json')
      .set('X-Sync-Signature', signature ?? signCatalogueSync(secret, raw))
      .send(raw);
  }

  const productId = uuidv7();
  const variantA = uuidv7();
  const variantB = uuidv7();

  it('applies a signed envelope: shared rows land, the local market is off and nothing is priced', async () => {
    created.push(productId);
    const first = envelope(productId, [variantA, variantB]);
    const res = await post(target, first).expect(200);
    expect(res.body).toEqual({ received: true, duplicate: false, applied: true });

    const [product] = await db.select().from(products).where(eq(products.id, productId));
    expect(product).toMatchObject({ title: first.product.title, status: 'live', categoryId });
    const rows = await db.select().from(variants).where(eq(variants.productId, productId));
    expect(rows.map((v) => [v.id, v.active]).sort()).toEqual(
      [
        [variantA, true],
        [variantB, true],
      ].sort(),
    );
    expect(
      await db.select().from(productMedia).where(eq(productMedia.productId, productId)),
    ).toHaveLength(1);
    const markets = await db
      .select()
      .from(productMarkets)
      .where(eq(productMarkets.productId, productId));
    expect(markets.map((m) => [m.market.trim(), m.active])).toEqual([['IN', false]]);
    expect(
      await db
        .select()
        .from(variantPrices)
        .where(inArray(variantPrices.variantId, [variantA, variantB])),
    ).toHaveLength(0);
    const [state] = await db
      .select()
      .from(catalogueSyncState)
      .where(eq(catalogueSyncState.productId, productId));
    expect(state?.eventId).toBe(first.eventId);

    // Replays are stored once and never applied twice; a bad signature or a market-local field is refused.
    const replay = await post(target, first).expect(200);
    expect(replay.body).toEqual({ received: true, duplicate: true, applied: false });
    await post(target, envelope(productId, [variantA]), 'f'.repeat(64)).expect(401);
    const withPrice = envelope(productId, [variantA]) as unknown as {
      variants: Record<string, unknown>[];
    };
    withPrice.variants[0]!['prices'] = { AE: { price: 1, mrp: 1 } };
    await post(target, withPrice as unknown as CatalogueSyncEnvelope).expect(400);
  });

  it('applies newer events, switches off variants that left the envelope, and skips stale ones', async () => {
    const newer = envelope(productId, [variantA], {
      title: `Synced kurta ${stamp} renamed`,
      emittedAt: new Date(Date.now() + 1000).toISOString(),
    });
    expect((await post(target, newer).expect(200)).body.applied).toBe(true);
    const rows = await db.select().from(variants).where(eq(variants.productId, productId));
    expect(rows.find((v) => v.id === variantB)?.active).toBe(false);
    expect(rows.find((v) => v.id === variantA)?.active).toBe(true);
    const [renamed] = await db.select().from(products).where(eq(products.id, productId));
    expect(renamed?.title).toBe(newer.product.title);

    const stale = envelope(productId, [variantA, variantB], {
      title: 'Old title',
      emittedAt: new Date(Date.now() - 60_000).toISOString(),
    });
    const res = await post(target, stale).expect(200);
    expect(res.body).toEqual({ received: true, duplicate: false, applied: false });
    const [unchanged] = await db.select().from(products).where(eq(products.id, productId));
    expect(unchanged?.title).toBe(newer.product.title);
  });

  it('is not served by a stack that is not the target', async () => {
    await post(source, envelope(productId, [variantA])).expect(404);
  });

  it('builds envelopes from shared fields only', async () => {
    const service = source.get(CatalogueSyncService);
    const built = await service.envelope(productId);
    expect(built).not.toBeNull();
    expect(built!.product).not.toHaveProperty('markets');
    expect(built!.product).not.toHaveProperty('ratingAvg');
    expect(built!.variants[0]).not.toHaveProperty('prices');
    expect(built!.media[0]!.files.map((f) => f.key)).toContain(`uploads/sync-${stamp}.jpg`);
    expect(await service.envelope(uuidv7())).toBeNull();
  });

  it('copies the image objects an envelope names into its own storage (T6.4b)', async () => {
    const staff = await staffSession(target, '+919987000002', 'catalogue');
    const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#d9381e' } })
      .png()
      .toBuffer();
    const presign = await request(target.getHttpServer())
      .post('/v1/admin/media/uploads')
      .set(staff)
      .send({ filename: 'photo.png', contentType: 'image/png', sizeBytes: png.length })
      .expect(201);
    const sourceKey = presign.body.key as string;
    const url = new URL(presign.body.url);
    await request(target.getHttpServer())
      .put(url.pathname + url.search)
      .set('Content-Type', 'image/png')
      .send(png)
      .expect(204);

    // The envelope names a key this stack does not have, served from the "source" CDN.
    const copiedKey = `products/${productId}/copied-${stamp}.png`;
    const body = envelope(productId, [variantA], {
      emittedAt: new Date(Date.now() + 2000).toISOString(),
    });
    const elsewhereKey = `products/${productId}/elsewhere-${stamp}.png`;
    body.media[0]!.files = [
      { key: copiedKey, url: `http://127.0.0.1:${port}/v1/media/local/${sourceKey}` },
      // Not the source CDN: never fetched, whatever it points at.
      { key: elsewhereKey, url: `http://127.0.0.1:${port + 1}/v1/media/local/${sourceKey}` },
    ];
    expect((await post(target, body).expect(200)).body.applied).toBe(true);

    const storage = target.get<MediaStorage>(MEDIA_STORAGE);
    const deadline = Date.now() + 15_000;
    let copied = await storage.get(copiedKey);
    while (!copied && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 250));
      copied = await storage.get(copiedKey);
    }
    expect(copied).not.toBeNull();
    expect(copied!.contentType).toBe('image/png');
    expect(copied!.body.equals(png)).toBe(true);
    expect(await storage.exists(elsewhereKey)).toBe(false);
  });

  it('refuses shared-field edits on a target stack while market switches and prices stay open (T6.4b)', async () => {
    const staff = await staffSession(target, '+919987000005', 'catalogue');
    const api = () => request(target.getHttpServer());
    const managed = { reason: 'catalogue_managed_elsewhere' };
    expect(
      (
        await api()
          .post('/v1/admin/products')
          .set(staff)
          .send({ slug: `local-${stamp}`, title: 'Local', categoryId, attributes: {} })
          .expect(409)
      ).body,
    ).toMatchObject(managed);
    await api()
      .patch(`/v1/admin/products/${productId}`)
      .set(staff)
      .send({ title: 'Renamed locally' })
      .expect(409);
    await api()
      .post(`/v1/admin/products/${productId}/variants`)
      .set(staff)
      .send({ sku: `LOCAL-${stamp}`, size: 'L', colour: 'Indigo', weightG: 300 })
      .expect(409);
    await api()
      .patch(`/v1/admin/products/${productId}/variants/${variantA}`)
      .set(staff)
      .send({ active: false })
      .expect(409);
    await api()
      .delete(`/v1/admin/products/${productId}/variants/${variantA}`)
      .set(staff)
      .expect(409);
    const mediaIds = (
      await db
        .select({ id: productMedia.id })
        .from(productMedia)
        .where(eq(productMedia.productId, productId))
    ).map((m) => m.id);
    await api()
      .put(`/v1/admin/products/${productId}/media/order`)
      .set(staff)
      .send({ ids: mediaIds })
      .expect(409);
    await api()
      .post(`/v1/admin/products/${productId}/media`)
      .set(staff)
      .send({ key: 'uploads/00000000-0000-4000-8000-000000000000.png', alt: 'x' })
      .expect(409);
    await api()
      .post('/v1/admin/products/import')
      .set(staff)
      .set('Content-Type', 'text/csv')
      .send('sku\nSYNC-x')
      .expect(409);

    // Market-local decisions are made here.
    await api()
      .put(`/v1/admin/products/${productId}/markets/IN`)
      .set(staff)
      .send({ active: false, freeDelivery: false, codAvailable: true })
      .expect(200);
    const priced = await api()
      .put(`/v1/admin/products/${productId}/variants/${variantA}/prices/IN`)
      .set(staff)
      .send({ price: 219900, mrp: 249900 })
      .expect(200);
    expect(priced.body.variants[0].prices.IN).toEqual({ price: 219900, mrp: 249900 });

    // The console learns the role from the market settings.
    const admin = await staffSession(target, '+919987000003', 'admin');
    expect((await api().get('/v1/admin/market').set(admin).expect(200)).body.catalogueSync).toBe(
      'target',
    );
    const sourceAdmin = await staffSession(source, '+919987000004', 'admin');
    expect(
      (await request(source.getHttpServer()).get('/v1/admin/market').set(sourceAdmin).expect(200))
        .body.catalogueSync,
    ).toBe('source');
  });

  it('publishes a product change from the source stack to the target', async () => {
    const staff = await staffSession(source, '+919987000001', 'catalogue');
    const res = await request(source.getHttpServer())
      .post('/v1/admin/products')
      .set(staff)
      .send({
        slug: `published-kurta-${stamp}`,
        title: `Published kurta ${stamp}`,
        categoryId,
        attributes: {},
      })
      .expect(201);
    const id = res.body.id as string;
    created.push(id);

    const deadline = Date.now() + 15_000;
    let event: { processedAt: Date | null } | undefined;
    while (Date.now() < deadline && !event?.processedAt) {
      [event] = await db
        .select({ processedAt: webhookEvents.processedAt })
        .from(webhookEvents)
        .where(
          and(
            eq(webhookEvents.provider, 'catalogue_sync'),
            sql`${webhookEvents.payload}->'product'->>'id' = ${id}`,
          ),
        );
      if (!event?.processedAt) await new Promise((r) => setTimeout(r, 250));
    }
    expect(event?.processedAt).toBeTruthy();
    const [state] = await db
      .select()
      .from(catalogueSyncState)
      .where(eq(catalogueSyncState.productId, id));
    expect(state).toBeTruthy();
  });
});
