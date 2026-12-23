import type { INestApplication } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DRIZZLE } from '../src/db/db.module';
import type { Db } from '../src/db/db.module';
import {
  auditLog,
  stockLevels,
  stockMovements,
  stockReservations,
  variants,
} from '../src/db/schema';
import { InventoryService, SoldOutError } from '../src/inventory/inventory.service';
import { OrdersService } from '../src/orders/orders.service';
import { createTestApp } from './app';
import { bearer, signIn, staffSession } from './helpers';

/**
 * Phone series 99730. Adds its own variant to the charcoal chinos, a seeded product no other suite
 * touches: suites that pick a variant by position would otherwise land on this unstocked one.
 */
describe('availability and bin locations (T5.3b)', () => {
  let app: INestApplication;
  let db: Db;
  let inventory: InventoryService;
  let orders: OrdersService;
  let catalogue: Record<string, string>;
  let warehouse: Record<string, string>;
  let shopper: { accessToken: string; user: { id: string } };
  let warehouseId: string;
  let productId: string;
  let variantId: string;
  const stamp = Date.now().toString(36);
  const sku = `AVAIL-${stamp}`;
  const slug = 'charcoal-stretch-chinos';
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DRIZZLE);
    inventory = app.get(InventoryService);
    orders = app.get(OrdersService);
    catalogue = await staffSession(app, '+919973000001', 'catalogue');
    warehouse = await staffSession(app, '+919973000002', 'warehouse');
    shopper = await signIn(app, '+919973000003');
    warehouseId = (await inventory.warehouseFor('IN')).id;
    const found = (
      await api().get('/v1/admin/products').set(catalogue).query({ q: slug }).expect(200)
    ).body.items as { id: string; variants: { size: string; colour: string }[] }[];
    productId = found[0]!.id;
    // Same size and colour as a seeded variant, so the search facets for the product do not change.
    const sibling = found[0]!.variants[0]!;
    const created = await api()
      .post(`/v1/admin/products/${productId}/variants`)
      .set(catalogue)
      .send({ sku, size: sibling.size, colour: sibling.colour, weightG: 400, position: 99 })
      .expect(201);
    variantId = (created.body.variants as { sku: string; id: string }[]).find(
      (v) => v.sku === sku,
    )!.id;
    await api()
      .put(`/v1/admin/products/${productId}/variants/${variantId}/prices/IN`)
      .set(catalogue)
      .send({ price: 10000, mrp: 12000 })
      .expect(200);
  });

  afterAll(async () => {
    await db.delete(stockReservations).where(eq(stockReservations.variantId, variantId));
    await db.delete(stockMovements).where(eq(stockMovements.variantId, variantId));
    await db.delete(stockLevels).where(eq(stockLevels.variantId, variantId));
    await db.delete(variants).where(eq(variants.id, variantId));
    await app.close();
  });

  const level = async () =>
    (
      await db
        .select()
        .from(stockLevels)
        .where(and(eq(stockLevels.variantId, variantId), eq(stockLevels.warehouseId, warehouseId)))
    )[0];
  const variantInStock = async () => {
    const res = await api().get(`/v1/products/${slug}`).expect(200);
    return (res.body.variants as { id: string; inStock: boolean }[]).find(
      (v) => v.id === variantId,
    )!.inStock;
  };
  const newOrder = () =>
    db.transaction((tx) =>
      orders.insert(
        tx,
        {
          userId: shopper.user.id,
          market: 'IN',
          currency: 'INR',
          addressSnapshot: {
            name: 'A',
            phone: '+919973000003',
            line1: '1',
            city: 'C',
            region: 'R',
          },
          status: 'pending_payment',
          paymentMethod: 'online',
          totalMrp: 1,
          productDiscount: 0,
          total: 1,
        },
        [],
        shopper.user.id,
      ),
    );

  it('shows a variant as sold out until stock arrives, and again once it is all reserved', async () => {
    expect(await variantInStock()).toBe(false);
    const card = await api().get('/v1/products').query({ ids: productId }).expect(200);
    expect(card.body.items[0].inStock).toBe(true); // the seeded sizes still have stock

    await db.transaction((tx) =>
      inventory.receive(tx, { warehouseId, variantId, qty: 3, unitCost: 5000, actorId: null }),
    );
    expect(await variantInStock()).toBe(true);

    const order = await newOrder();
    await db.transaction((tx) =>
      inventory.reserve(tx, {
        orderId: order.id,
        warehouseId,
        lines: [{ variantId, qty: 3 }],
        actorId: null,
        expiresAt: null,
      }),
    );
    expect(await variantInStock()).toBe(false);
    await db.transaction((tx) =>
      inventory.release(tx, { orderId: order.id, actorId: null, reason: 'test' }),
    );
    expect(await variantInStock()).toBe(true);
  });

  it('lists stock levels with a low-stock flag and lets warehouse staff set bin and reorder fields', async () => {
    await api().get('/v1/admin/inventory/levels').set(bearer(shopper.accessToken)).expect(403);

    const set = await api()
      .put(`/v1/admin/inventory/levels/${variantId}`)
      .set(warehouse)
      .send({ binLocation: 'A-12', reorderPoint: 5, reorderQty: 10 })
      .expect(200);
    expect(set.body).toMatchObject({
      variantId,
      sku,
      onHand: 3,
      reserved: 0,
      available: 3,
      binLocation: 'A-12',
      reorderPoint: 5,
      reorderQty: 10,
      low: true,
    });

    const listed = await api()
      .get('/v1/admin/inventory/levels')
      .set(warehouse)
      .query({ q: sku })
      .expect(200);
    expect(listed.body.total).toBe(1);
    expect(listed.body.items[0]).toMatchObject({ variantId, binLocation: 'A-12', low: true });
    const low = await api()
      .get('/v1/admin/inventory/levels')
      .set(warehouse)
      .query({ low: 'true', pageSize: 100 })
      .expect(200);
    expect((low.body.items as { variantId: string }[]).some((i) => i.variantId === variantId)).toBe(
      true,
    );

    const audits = await db.select().from(auditLog).where(eq(auditLog.entityId, variantId));
    expect(audits.map((a) => a.action)).toContain('stock.level.settings');

    const after = await level();
    expect(after).toMatchObject({
      onHand: 3,
      binLocation: 'A-12',
      reorderPoint: 5,
      reorderQty: 10,
    });
  });

  // Many small transactions; given extra time because the whole suite shares one database.
  it(
    'keeps on_hand and reserved non-negative and equal to the sum of movements through a random sequence',
    { timeout: 90_000 },
    async () => {
      // mulberry32: a tiny seeded generator so a failure can be replayed.
      let seed = 0x5eed1234;
      const rand = () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      const pick = (n: number) => Math.floor(rand() * n);
      const held: string[] = [];
      const log: string[] = [];

      const check = async () => {
        const row = (await level()) ?? { onHand: 0, reserved: 0 };
        const moves = await db
          .select()
          .from(stockMovements)
          .where(eq(stockMovements.variantId, variantId));
        let onHand = 0;
        let reserved = 0;
        for (const m of moves) {
          if (
            m.type === 'receipt' ||
            m.type === 'adjustment' ||
            m.type === 'sale' ||
            m.type === 'count'
          ) {
            onHand += m.qty;
          }
          if (m.type === 'reserve') reserved += m.qty;
          if (m.type === 'release') reserved -= m.qty;
          if (m.type === 'sale') reserved += m.qty; // sale qty is negative
        }
        const context = log.slice(-5).join(' | ');
        expect(row.onHand, context).toBeGreaterThanOrEqual(0);
        expect(row.reserved, context).toBeGreaterThanOrEqual(0);
        expect(row.reserved, context).toBeLessThanOrEqual(row.onHand);
        expect(row.onHand, context).toBe(onHand);
        expect(row.reserved, context).toBe(reserved);
      };

      for (let step = 0; step < 80; step++) {
        const op = pick(5);
        try {
          if (op === 0) {
            const qty = 1 + pick(8);
            log.push(`receive ${qty}`);
            await db.transaction((tx) =>
              inventory.receive(tx, {
                warehouseId,
                variantId,
                qty,
                unitCost: 1000 + pick(9000),
                actorId: null,
              }),
            );
          } else if (op === 1) {
            const delta = (pick(2) ? 1 : -1) * (1 + pick(5));
            log.push(`adjust ${delta}`);
            await db.transaction((tx) =>
              inventory.adjust(tx, {
                warehouseId,
                variantId,
                delta,
                reason: 'count correction',
                actorId: null,
              }),
            );
          } else if (op === 2) {
            const qty = 1 + pick(4);
            const order = await newOrder();
            log.push(`reserve ${qty}`);
            await db.transaction((tx) =>
              inventory.reserve(tx, {
                orderId: order.id,
                warehouseId,
                lines: [{ variantId, qty }],
                actorId: null,
                expiresAt: null,
              }),
            );
            held.push(order.id);
          } else if (op === 3 && held.length) {
            const orderId = held.splice(pick(held.length), 1)[0]!;
            log.push('release');
            await db.transaction((tx) =>
              inventory.release(tx, { orderId, actorId: null, reason: 'random' }),
            );
          } else if (op === 4 && held.length) {
            const orderId = held.splice(pick(held.length), 1)[0]!;
            log.push('consume');
            await db.transaction((tx) => inventory.consume(tx, { orderId, actorId: null }));
          }
        } catch (err) {
          // Only ever the clean "sold out" refusal, which must leave the level untouched.
          expect(err, log.at(-1)).toBeInstanceOf(SoldOutError);
          log.push('(refused)');
        }
        await check();
      }
      // Every kind of movement took part, including at least one clean refusal.
      for (const kind of ['receive', 'adjust', 'reserve', 'release', 'consume', '(refused)']) {
        expect(
          log.some((l) => l.startsWith(kind)),
          kind,
        ).toBe(true);
      }
    },
  );
});
