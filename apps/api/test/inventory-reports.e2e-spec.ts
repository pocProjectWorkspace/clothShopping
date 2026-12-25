import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DRIZZLE } from '../src/db/db.module';
import type { Db } from '../src/db/db.module';
import { InventoryService } from '../src/inventory/inventory.service';
import { createTestApp } from './app';
import { bearer, removeVariants, signIn, staffSession } from './helpers';

const today = () => new Date().toISOString().slice(0, 10);

/** Phone series 99790. Adds its own variant to the charcoal chinos; reads only aggregate reports. */
describe('inventory reports (T5.6b, STK-12)', () => {
  let app: INestApplication;
  let db: Db;
  let inventory: InventoryService;
  let warehouse: Record<string, string>;
  let finance: Record<string, string>;
  let shopper: string;
  let warehouseId: string;
  let variantId: string;
  let productId: string;
  const stamp = Date.now().toString(36);
  const sku = `RPT-${stamp}`;
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DRIZZLE);
    inventory = app.get(InventoryService);
    const catalogue = await staffSession(app, '+919979000001', 'catalogue');
    warehouse = await staffSession(app, '+919979000002', 'warehouse');
    finance = await staffSession(app, '+919979000003', 'finance');
    shopper = (await signIn(app, '+919979000004')).accessToken;
    warehouseId = (await inventory.warehouseFor('IN')).id;
    const found = (
      await api()
        .get('/v1/admin/products')
        .set(catalogue)
        .query({ q: 'charcoal-stretch-chinos' })
        .expect(200)
    ).body.items as { id: string; variants: { size: string; colour: string }[] }[];
    productId = found[0]!.id;
    const sibling = found[0]!.variants[0]!;
    const created = await api()
      .post(`/v1/admin/products/${productId}/variants`)
      .set(catalogue)
      .send({ sku, size: sibling.size, colour: sibling.colour, weightG: 400, position: 93 })
      .expect(201);
    variantId = (created.body.variants as { sku: string; id: string }[]).find(
      (v) => v.sku === sku,
    )!.id;
    await db.transaction(async (tx) => {
      await inventory.receive(tx, {
        warehouseId,
        variantId,
        qty: 10,
        unitCost: 30000,
        actorId: null,
      });
      await inventory.adjust(tx, {
        warehouseId,
        variantId,
        delta: -2,
        reason: 'damaged',
        actorId: null,
      });
    });
  });

  afterAll(async () => {
    await removeVariants(db, [variantId]);
    await app.close();
  });

  it('values stock on hand at average cost, in total and per category', async () => {
    await api().get('/v1/admin/reports/stock').set(bearer(shopper)).expect(403);
    const res = await api().get('/v1/admin/reports/stock').set(finance).expect(200);
    expect(res.body).toMatchObject({ market: 'IN', currency: 'INR' });
    expect(res.body.totals.skus).toBeGreaterThanOrEqual(1);
    expect(res.body.totals.onHand).toBeGreaterThanOrEqual(8);
    expect(res.body.totals.value).toBeGreaterThanOrEqual(8 * 30000);
    const categories = res.body.byCategory as {
      name: string;
      skus: number;
      onHand: number;
      value: number;
    }[];
    const chinos =
      categories.find((c) => /trouser|bottom|men|pant|chino/i.test(c.name)) ?? categories[0]!;
    expect(chinos.skus).toBeGreaterThanOrEqual(1);
    expect(categories.reduce((s, c) => s + c.value, 0)).toBe(res.body.totals.value);
    // The warehouse may look too.
    await api().get('/v1/admin/reports/stock').set(warehouse).expect(200);
  });

  it('sums movements by type and day, valued at cost, and filters by type', async () => {
    await api()
      .get('/v1/admin/reports/movements')
      .set(finance)
      .query({ from: 'yesterday' })
      .expect(400);
    await api()
      .get('/v1/admin/reports/movements')
      .set(finance)
      .query({ from: '2027-01-02', to: '2027-01-01' })
      .expect(400);

    const res = await api()
      .get('/v1/admin/reports/movements')
      .set(warehouse)
      .query({ from: today(), to: today() })
      .expect(200);
    expect(res.body.byType.receipt.units).toBeGreaterThanOrEqual(10);
    expect(res.body.byType.receipt.value).toBeGreaterThanOrEqual(10 * 30000);
    expect(res.body.byType.adjustment.units).toBeGreaterThanOrEqual(2);
    const days = res.body.byDay as { day: string; type: string; units: number }[];
    expect(days.some((d) => d.day === today() && d.type === 'receipt')).toBe(true);

    const only = await api()
      .get('/v1/admin/reports/movements')
      .set(warehouse)
      .query({ from: today(), to: today(), type: 'receipt' })
      .expect(200);
    expect(Object.keys(only.body.byType)).toEqual(['receipt']);
    expect((only.body.byDay as { type: string }[]).every((d) => d.type === 'receipt')).toBe(true);
  });

  it('lists slow movers: stock on the shelf with no sale in the window', async () => {
    const res = await api()
      .get('/v1/admin/reports/slow-movers')
      .set(finance)
      .query({ days: 30 })
      .expect(200);
    expect(res.body.days).toBe(30);
    const mine = (
      res.body.items as { sku: string; onHand: number; value: number; lastSaleAt: string | null }[]
    ).find((i) => i.sku === sku);
    expect(mine).toMatchObject({ onHand: 8, value: 8 * 30000, lastSaleAt: null });
    await api().get('/v1/admin/reports/slow-movers').set(finance).query({ days: 0 }).expect(400);
  });

  it('reports sell-through per product and the age of stock on hand', async () => {
    const sell = await api()
      .get('/v1/admin/reports/sell-through')
      .set(finance)
      .query({ from: today(), to: today() })
      .expect(200);
    const product = (
      sell.body.items as {
        productId: string;
        sold: number;
        onHand: number;
        sellThroughBp: number;
      }[]
    ).find((i) => i.productId === productId);
    expect(product).toBeDefined();
    expect(product!.onHand).toBeGreaterThanOrEqual(8);
    expect(product!.sellThroughBp).toBeGreaterThanOrEqual(0);
    expect(product!.sellThroughBp).toBeLessThanOrEqual(10_000);

    const age = await api().get('/v1/admin/reports/ageing').set(warehouse).expect(200);
    const buckets = age.body.buckets as {
      label: string;
      skus: number;
      onHand: number;
      value: number;
    }[];
    expect(buckets.map((b) => b.label)).toEqual(['0-30', '31-60', '61-90', '90+']);
    expect(buckets[0]!.onHand).toBeGreaterThanOrEqual(8);
    expect(buckets[0]!.value).toBeGreaterThanOrEqual(8 * 30000);
    const oldest = age.body.items as { sku: string; ageDays: number; onHand: number }[];
    expect(oldest.find((i) => i.sku === sku)).toMatchObject({ ageDays: 0, onHand: 8 });
  });
});
