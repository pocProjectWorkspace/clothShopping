import type { INestApplication } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DRIZZLE } from '../src/db/db.module';
import type { Db } from '../src/db/db.module';
import {
  goodsReceipts,
  purchaseOrderLines,
  purchaseOrders,
  stockLevels,
  stockMovements,
  suppliers,
  variants,
} from '../src/db/schema';
import { InventoryService } from '../src/inventory/inventory.service';
import { createTestApp } from './app';
import { bearer, signIn, staffSession } from './helpers';

/** Phone series 99770. Adds its own barcoded variant to the charcoal chinos and receives stock on it. */
describe('goods receipts (T5.4b, STK-6, STK-11)', () => {
  let app: INestApplication;
  let db: Db;
  let inventory: InventoryService;
  let warehouse: Record<string, string>;
  let shopper: string;
  let warehouseId: string;
  let variantId: string;
  let supplierId: string;
  const stamp = Date.now().toString(36);
  const sku = `GR-${stamp}`;
  const barcode = `890${Date.now()}`;
  const api = () => request(app.getHttpServer());

  const level = async () =>
    (
      await db
        .select({ onHand: stockLevels.onHand, avgCost: stockLevels.avgCost })
        .from(stockLevels)
        .where(and(eq(stockLevels.variantId, variantId), eq(stockLevels.warehouseId, warehouseId)))
    )[0]!;

  const newSentOrder = async (qty: number, unitCost: number) => {
    const created = await api()
      .post('/v1/admin/inventory/purchase-orders')
      .set(warehouse)
      .send({ supplierId, lines: [{ variantId, qtyOrdered: qty, unitCost }] })
      .expect(201);
    await api()
      .post(`/v1/admin/inventory/purchase-orders/${created.body.id}/send`)
      .set(warehouse)
      .expect(200);
    return created.body as { id: string; lines: { id: string }[] };
  };

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DRIZZLE);
    inventory = app.get(InventoryService);
    const catalogue = await staffSession(app, '+919977000001', 'catalogue');
    warehouse = await staffSession(app, '+919977000002', 'warehouse');
    shopper = (await signIn(app, '+919977000003')).accessToken;
    warehouseId = (await inventory.warehouseFor('IN')).id;
    const found = (
      await api()
        .get('/v1/admin/products')
        .set(catalogue)
        .query({ q: 'charcoal-stretch-chinos' })
        .expect(200)
    ).body.items as { id: string; variants: { size: string; colour: string }[] }[];
    const sibling = found[0]!.variants[0]!;
    const created = await api()
      .post(`/v1/admin/products/${found[0]!.id}/variants`)
      .set(catalogue)
      .send({
        sku,
        size: sibling.size,
        colour: sibling.colour,
        weightG: 400,
        position: 95,
        barcode,
      })
      .expect(201);
    variantId = (created.body.variants as { sku: string; id: string }[]).find(
      (v) => v.sku === sku,
    )!.id;
    // Ten units already on the shelf at 300.00 each.
    await db.transaction((tx) =>
      inventory.receive(tx, { warehouseId, variantId, qty: 10, unitCost: 30000, actorId: null }),
    );
    supplierId = (
      await api()
        .post('/v1/admin/inventory/suppliers')
        .set(warehouse)
        .send({ name: `Mill ${stamp}` })
        .expect(201)
    ).body.id;
  });

  afterAll(async () => {
    const orders = await db
      .select({ id: purchaseOrders.id })
      .from(purchaseOrders)
      .where(eq(purchaseOrders.supplierId, supplierId));
    for (const o of orders) {
      await db.delete(goodsReceipts).where(eq(goodsReceipts.purchaseOrderId, o.id));
      await db.delete(purchaseOrderLines).where(eq(purchaseOrderLines.purchaseOrderId, o.id));
      await db.delete(purchaseOrders).where(eq(purchaseOrders.id, o.id));
    }
    await db.delete(suppliers).where(eq(suppliers.id, supplierId));
    await db.delete(stockMovements).where(eq(stockMovements.variantId, variantId));
    await db.delete(stockLevels).where(eq(stockLevels.variantId, variantId));
    await db.delete(variants).where(eq(variants.id, variantId));
    await app.close();
  });

  it('receives a sent order in parts by barcode, moving the average cost, and accepts over-delivery', async () => {
    const order = await newSentOrder(10, 50000);
    const url = `/v1/admin/inventory/purchase-orders/${order.id}/receipts`;

    await api()
      .post(url)
      .set(bearer(shopper))
      .send({ lines: [{ barcode, qty: 1 }] })
      .expect(403);
    await api().post(url).set(warehouse).send({ lines: [] }).expect(400);
    await api()
      .post(url)
      .set(warehouse)
      .send({ lines: [{ barcode: 'nope', qty: 1 }] })
      .expect(400);
    await api()
      .post(url)
      .set(warehouse)
      .send({ lines: [{ barcode, qty: 0 }] })
      .expect(400);

    // A scan of four boxes.
    const first = await api()
      .post(url)
      .set(warehouse)
      .send({ lines: [{ barcode, qty: 4 }], note: 'Box 1 of 3' })
      .expect(201);
    expect(first.body).toMatchObject({
      purchaseOrderId: order.id,
      note: 'Box 1 of 3',
      lines: [{ poLineId: order.lines[0]!.id, variantId, sku, qty: 4 }],
    });
    let po = (
      await api().get(`/v1/admin/inventory/purchase-orders/${order.id}`).set(warehouse).expect(200)
    ).body;
    expect(po).toMatchObject({
      status: 'partly_received',
      unitsReceived: 4,
      lines: [{ qtyReceived: 4 }],
    });
    // (10 × 30000 + 4 × 50000) / 14 = 35714.28…
    expect(await level()).toEqual({ onHand: 14, avgCost: 35714 });
    const moves = await db
      .select()
      .from(stockMovements)
      .where(
        and(eq(stockMovements.variantId, variantId), eq(stockMovements.refType, 'goods_receipt')),
      );
    expect(moves.map((m) => [m.type, m.qty, m.unitCost, m.refId])).toEqual([
      ['receipt', 4, 50000, first.body.id],
    ]);

    // The rest arrives with two extra: received above ordered is kept and the order completes.
    const second = await api()
      .post(url)
      .set(warehouse)
      .send({ lines: [{ poLineId: order.lines[0]!.id, qty: 8 }] })
      .expect(201);
    expect(second.body.lines[0]).toMatchObject({ qty: 8 });
    po = (
      await api().get(`/v1/admin/inventory/purchase-orders/${order.id}`).set(warehouse).expect(200)
    ).body;
    expect(po).toMatchObject({
      status: 'received',
      unitsOrdered: 10,
      unitsReceived: 12,
      lines: [{ qtyOrdered: 10, qtyReceived: 12 }],
    });
    expect((await level()).onHand).toBe(22);

    const receipts = await api().get(url).set(warehouse).expect(200);
    expect((receipts.body.items as { id: string }[]).map((r) => r.id)).toEqual([
      second.body.id,
      first.body.id,
    ]);

    // Nothing more can be received or cancelled once complete.
    await api()
      .post(url)
      .set(warehouse)
      .send({ lines: [{ barcode, qty: 1 }] })
      .expect(409);
    await api()
      .post(`/v1/admin/inventory/purchase-orders/${order.id}/cancel`)
      .set(warehouse)
      .expect(409);
  });

  it('closes a short delivery, recording what never came', async () => {
    const order = await newSentOrder(10, 40000);
    const url = `/v1/admin/inventory/purchase-orders/${order.id}`;
    await api().post(`${url}/close`).set(warehouse).send({ note: 'nothing arrived' }).expect(409);

    await api()
      .post(`${url}/receipts`)
      .set(warehouse)
      .send({ lines: [{ sku, qty: 3 }] })
      .expect(201);
    await api().post(`${url}/cancel`).set(warehouse).expect(409);
    const closed = await api()
      .post(`${url}/close`)
      .set(warehouse)
      .send({ note: 'Supplier confirms 7 short' })
      .expect(200);
    expect(closed.body).toMatchObject({
      status: 'received',
      closedShort: true,
      unitsReceived: 3,
      unitsShort: 7,
      lines: [{ qtyOrdered: 10, qtyReceived: 3 }],
    });
    await api().post(`${url}/close`).set(warehouse).send({ note: 'again' }).expect(409);
    expect((await level()).onHand).toBe(25);

    // A draft cannot take receipts.
    const draft = await api()
      .post('/v1/admin/inventory/purchase-orders')
      .set(warehouse)
      .send({ supplierId, lines: [{ variantId, qtyOrdered: 1, unitCost: 1 }] })
      .expect(201);
    await api()
      .post(`/v1/admin/inventory/purchase-orders/${draft.body.id}/receipts`)
      .set(warehouse)
      .send({ lines: [{ sku, qty: 1 }] })
      .expect(409);
  });
});
