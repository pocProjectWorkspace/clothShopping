import type { INestApplication } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DRIZZLE } from '../src/db/db.module';
import type { Db } from '../src/db/db.module';
import { stockAdjustments, stockLevels, stockMovements, variants } from '../src/db/schema';
import { InventoryService } from '../src/inventory/inventory.service';
import { createTestApp } from './app';
import { bearer, signIn, staffSession } from './helpers';

/** Phone series 99740. Adds its own variant to the charcoal chinos, like the availability suite. */
describe('stock adjustments with a second approver (T5.3c, STK-7)', () => {
  let app: INestApplication;
  let db: Db;
  let inventory: InventoryService;
  let warehouse: Record<string, string>;
  let adminA: Record<string, string>;
  let adminB: Record<string, string>;
  let shopper: string;
  let warehouseId: string;
  let variantId: string;
  const stamp = Date.now().toString(36);
  const sku = `ADJ-${stamp}`;
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DRIZZLE);
    inventory = app.get(InventoryService);
    const catalogue = await staffSession(app, '+919974000001', 'catalogue');
    warehouse = await staffSession(app, '+919974000002', 'warehouse');
    adminA = await staffSession(app, '+919974000003', 'admin');
    adminB = await staffSession(app, '+919974000004', 'admin');
    shopper = (await signIn(app, '+919974000005')).accessToken;
    warehouseId = (await inventory.warehouseFor('IN')).id;
    const found = (
      await api()
        .get('/v1/admin/products')
        .set(catalogue)
        .query({ q: 'charcoal-stretch-chinos' })
        .expect(200)
    ).body.items as { id: string; variants: { size: string; colour: string }[] }[];
    const product = found[0]!;
    const sibling = product.variants[0]!;
    const created = await api()
      .post(`/v1/admin/products/${product.id}/variants`)
      .set(catalogue)
      .send({ sku, size: sibling.size, colour: sibling.colour, weightG: 400, position: 98 })
      .expect(201);
    variantId = (created.body.variants as { sku: string; id: string }[]).find(
      (v) => v.sku === sku,
    )!.id;
    // 40 units at ₹500 each: the weighted average cost the approval rule values adjustments at.
    await db.transaction((tx) =>
      inventory.receive(tx, { warehouseId, variantId, qty: 40, unitCost: 50000, actorId: null }),
    );
  });

  afterAll(async () => {
    await db.delete(stockAdjustments).where(eq(stockAdjustments.variantId, variantId));
    await db.delete(stockMovements).where(eq(stockMovements.variantId, variantId));
    await db.delete(stockLevels).where(eq(stockLevels.variantId, variantId));
    await db.delete(variants).where(eq(variants.id, variantId));
    await app.close();
  });

  const onHand = async () =>
    (
      await db
        .select({ onHand: stockLevels.onHand })
        .from(stockLevels)
        .where(and(eq(stockLevels.variantId, variantId), eq(stockLevels.warehouseId, warehouseId)))
    )[0]!.onHand;

  it('applies a small adjustment at once, with the reason on the movement', async () => {
    await api()
      .post('/v1/admin/inventory/adjustments')
      .set(bearer(shopper))
      .send({ variantId, delta: -1, reason: 'damaged' })
      .expect(403);
    await api()
      .post('/v1/admin/inventory/adjustments')
      .set(warehouse)
      .send({ variantId, delta: 0, reason: 'damaged' })
      .expect(400);

    const res = await api()
      .post('/v1/admin/inventory/adjustments')
      .set(warehouse)
      .send({ variantId, delta: -2, reason: 'damaged', note: 'Torn at the seam' })
      .expect(201);
    expect(res.body).toMatchObject({
      variantId,
      sku,
      delta: -2,
      reason: 'damaged',
      note: 'Torn at the seam',
      value: 100000,
      status: 'applied',
      decidedBy: null,
    });
    expect(await onHand()).toBe(38);
    const moves = await db
      .select()
      .from(stockMovements)
      .where(and(eq(stockMovements.variantId, variantId), eq(stockMovements.type, 'adjustment')));
    expect(moves.map((m) => [m.qty, m.reason, m.approvedBy])).toEqual([[-2, 'damaged', null]]);
  });

  it('holds a large adjustment for a different admin, who approves or rejects it', async () => {
    // 30 units is above the market's unit threshold, so it waits.
    const big = await api()
      .post('/v1/admin/inventory/adjustments')
      .set(warehouse)
      .send({ variantId, delta: -30, reason: 'write_off', note: 'Water damage in bin A' })
      .expect(201);
    expect(big.body).toMatchObject({ status: 'pending', value: 1500000 });
    expect(await onHand()).toBe(38);

    // Above the market's value threshold as well: 50 × ₹500 = ₹25,000.
    const byAdmin = await api()
      .post('/v1/admin/inventory/adjustments')
      .set(adminA)
      .send({ variantId, delta: 50, reason: 'found' })
      .expect(201);
    expect(byAdmin.body.status).toBe('pending');

    const pending = await api()
      .get('/v1/admin/inventory/adjustments')
      .set(adminB)
      .query({ status: 'pending' })
      .expect(200);
    expect((pending.body.items as { id: string }[]).map((a) => a.id)).toEqual(
      expect.arrayContaining([big.body.id, byAdmin.body.id]),
    );

    // Warehouse staff cannot approve; the requester cannot approve their own.
    await api()
      .post(`/v1/admin/inventory/adjustments/${big.body.id}/approve`)
      .set(warehouse)
      .expect(403);
    await api()
      .post(`/v1/admin/inventory/adjustments/${byAdmin.body.id}/approve`)
      .set(adminA)
      .expect(409);

    const approved = await api()
      .post(`/v1/admin/inventory/adjustments/${big.body.id}/approve`)
      .set(adminB)
      .expect(200);
    expect(approved.body).toMatchObject({ status: 'approved' });
    expect(approved.body.decidedBy).not.toBeNull();
    expect(await onHand()).toBe(8);
    const moves = await db
      .select()
      .from(stockMovements)
      .where(and(eq(stockMovements.variantId, variantId), eq(stockMovements.type, 'adjustment')));
    const applied = moves.find((m) => m.qty === -30)!;
    expect(applied.reason).toBe('write_off');
    expect(applied.approvedBy).toBe(approved.body.decidedBy);

    const rejected = await api()
      .post(`/v1/admin/inventory/adjustments/${byAdmin.body.id}/reject`)
      .set(adminB)
      .send({ note: 'Count it first' })
      .expect(200);
    expect(rejected.body).toMatchObject({ status: 'rejected', decisionNote: 'Count it first' });
    expect(await onHand()).toBe(8);
    // Decided requests cannot be decided again.
    await api()
      .post(`/v1/admin/inventory/adjustments/${big.body.id}/approve`)
      .set(adminB)
      .expect(409);
  });
});
