import type { AddressInfo } from 'node:net';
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
import { signCatalogueSync } from '../src/sync/catalogue-sync.protocol';
import type { CatalogueSyncEnvelope } from '../src/sync/catalogue-sync.protocol';
import { CatalogueSyncService } from '../src/sync/catalogue-sync.service';
import { createTestApp } from './app';
import { staffSession } from './helpers';

const secret = 'catalogue-sync-e2e-secret-0123456789abcdef';

/**
 * The India stack publishes catalogue changes to the UAE stack (T6.4a). Two apps share the test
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

  beforeAll(async () => {
    target = await createTestApp({
      config: (c) => ({ ...c, catalogueSync: { role: 'target', secret, targetUrl: null } }),
    });
    await target.listen(0);
    const port = (target.getHttpServer().address() as AddressInfo).port;
    source = await createTestApp({
      config: (c) => ({
        ...c,
        catalogueSync: { role: 'source', secret, targetUrl: `http://127.0.0.1:${port}` },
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
