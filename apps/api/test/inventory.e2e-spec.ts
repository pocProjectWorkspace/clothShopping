import type { INestApplication } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DRIZZLE } from '../src/db/db.module';
import type { Db } from '../src/db/db.module';
import { stockLevels, stockMovements } from '../src/db/schema';
import { InventoryService, SoldOutError } from '../src/inventory/inventory.service';
import { OrdersService } from '../src/orders/orders.service';
import { createTestApp } from './app';
import { signIn } from './helpers';

const phone = (n: number) => `+9198900${String(n).padStart(5, '0')}`;

describe('inventory core: reservations (T5.3a)', () => {
  let app: INestApplication;
  let db: Db;
  let inventory: InventoryService;
  let orders: OrdersService;
  let userId: string;
  let warehouseId: string;
  let variantId: string;

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DRIZZLE);
    inventory = app.get(InventoryService);
    orders = app.get(OrdersService);
    userId = (await signIn(app, phone(1))).user.id;
    warehouseId = (await inventory.warehouseFor('IN')).id;
    // The lavender co-ord, size S: seeded with demo stock; this suite owns it. (Kurta M and L belong to the
    // checkout, payments and invoices suites; kurta XL to fulfilment.)
    const res = await request(app.getHttpServer())
      .get('/v1/products/lavender-linen-co-ord-set')
      .expect(200);
    const variants = res.body.variants as { id: string; size: string }[];
    variantId = variants.find((v) => v.size === 'S')!.id;
  });
  afterAll(() => app.close());

  const newOrder = () =>
    db.transaction((tx) =>
      orders.insert(
        tx,
        {
          userId,
          market: 'IN',
          currency: 'INR',
          addressSnapshot: {
            name: 'A',
            phone: '+919989000001',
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
        userId,
      ),
    );

  const level = async () =>
    (await db.select().from(stockLevels).where(eq(stockLevels.variantId, variantId))).find(
      (l) => l.warehouseId === warehouseId,
    )!;

  it('receives and adjusts stock, writing a movement each time', async () => {
    const before = await level();
    await db.transaction((tx) =>
      inventory.receive(tx, { warehouseId, variantId, qty: 5, unitCost: 20000, actorId: userId }),
    );
    await db.transaction((tx) =>
      inventory.adjust(tx, {
        warehouseId,
        variantId,
        delta: -2,
        reason: 'damaged',
        actorId: userId,
      }),
    );
    const after = await level();
    expect(after.onHand).toBe(before.onHand + 3);
    expect(after.version).toBe(before.version + 2);
    const moves = await db
      .select()
      .from(stockMovements)
      .where(eq(stockMovements.variantId, variantId));
    expect(moves.map((m) => [m.type, m.qty])).toEqual(
      expect.arrayContaining([
        ['receipt', 5],
        ['adjustment', -2],
      ]),
    );
  });

  it('reserves, then releases or consumes, keeping on hand and reserved in step (STK-3)', async () => {
    const start = await level();
    const a = await newOrder();
    await db.transaction((tx) =>
      inventory.reserve(tx, {
        orderId: a.id,
        warehouseId,
        lines: [{ variantId, qty: 2 }],
        actorId: userId,
        expiresAt: null,
      }),
    );
    expect((await level()).reserved).toBe(start.reserved + 2);
    expect(await inventory.available([variantId], warehouseId)).toEqual(
      new Map([[variantId, start.onHand - start.reserved - 2]]),
    );

    await db.transaction((tx) =>
      inventory.release(tx, { orderId: a.id, actorId: null, reason: 'timeout' }),
    );
    expect((await level()).reserved).toBe(start.reserved);

    const b = await newOrder();
    await db.transaction((tx) =>
      inventory.reserve(tx, {
        orderId: b.id,
        warehouseId,
        lines: [{ variantId, qty: 1 }],
        actorId: userId,
        expiresAt: null,
      }),
    );
    await db.transaction((tx) => inventory.consume(tx, { orderId: b.id, actorId: userId }));
    const end = await level();
    expect(end.onHand).toBe(start.onHand - 1);
    expect(end.reserved).toBe(start.reserved);
    const sale = (await db.select().from(stockMovements).where(eq(stockMovements.refId, b.id))).map(
      (m) => m.type,
    );
    expect(sale).toEqual(expect.arrayContaining(['reserve', 'sale']));
  });

  it('never lets two orders take the last unit (STK-4)', async () => {
    const current = await level();
    const available = current.onHand - current.reserved;
    await db.transaction((tx) =>
      inventory.adjust(tx, {
        warehouseId,
        variantId,
        delta: 1 - available,
        reason: 'count',
        actorId: userId,
      }),
    );
    const made = await Promise.all(Array.from({ length: 6 }, () => newOrder()));
    const results = await Promise.allSettled(
      made.map((o) =>
        db.transaction((tx) =>
          inventory.reserve(tx, {
            orderId: o.id,
            warehouseId,
            lines: [{ variantId, qty: 1 }],
            actorId: userId,
            expiresAt: null,
          }),
        ),
      ),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const failures = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(failures.every((r) => r.reason instanceof SoldOutError)).toBe(true);
    expect((failures[0]!.reason as SoldOutError).variantIds).toEqual([variantId]);
  });
});
