import type { INestApplication } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DRIZZLE } from '../src/db/db.module';
import type { Db } from '../src/db/db.module';
import {
  stockCountLines,
  stockCounts,
  stockLevels,
  stockMovements,
  variants,
} from '../src/db/schema';
import { InventoryService } from '../src/inventory/inventory.service';
import { createTestApp } from './app';
import { bearer, signIn, staffSession } from './helpers';

/** Phone series 99750. Adds its own variant to the charcoal chinos in a bin of its own. */
describe('stock counts (T5.3d, STK-8)', () => {
  let app: INestApplication;
  let db: Db;
  let inventory: InventoryService;
  let warehouse: Record<string, string>;
  let adminA: Record<string, string>;
  let adminB: Record<string, string>;
  let shopper: string;
  let warehouseId: string;
  let productId: string;
  let categoryId: string;
  let variantId: string;
  const stamp = Date.now().toString(36);
  const sku = `CNT-${stamp}`;
  const bin = `BIN-${stamp}`;
  const countIds: string[] = [];
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DRIZZLE);
    inventory = app.get(InventoryService);
    const catalogue = await staffSession(app, '+919975000001', 'catalogue');
    warehouse = await staffSession(app, '+919975000002', 'warehouse');
    adminA = await staffSession(app, '+919975000003', 'admin');
    adminB = await staffSession(app, '+919975000004', 'admin');
    shopper = (await signIn(app, '+919975000005')).accessToken;
    warehouseId = (await inventory.warehouseFor('IN')).id;
    const found = (
      await api()
        .get('/v1/admin/products')
        .set(catalogue)
        .query({ q: 'charcoal-stretch-chinos' })
        .expect(200)
    ).body.items as {
      id: string;
      categoryId: string;
      variants: { size: string; colour: string }[];
    }[];
    productId = found[0]!.id;
    categoryId = found[0]!.categoryId;
    const sibling = found[0]!.variants[0]!;
    const created = await api()
      .post(`/v1/admin/products/${productId}/variants`)
      .set(catalogue)
      .send({ sku, size: sibling.size, colour: sibling.colour, weightG: 400, position: 97 })
      .expect(201);
    variantId = (created.body.variants as { sku: string; id: string }[]).find(
      (v) => v.sku === sku,
    )!.id;
    await db.transaction((tx) =>
      inventory.receive(tx, { warehouseId, variantId, qty: 10, unitCost: 30000, actorId: null }),
    );
    await api()
      .put(`/v1/admin/inventory/levels/${variantId}`)
      .set(warehouse)
      .send({ binLocation: bin })
      .expect(200);
  });

  afterAll(async () => {
    // Counts this suite opened go with their lines (cascade); the category count also listed other SKUs.
    for (const id of countIds) await db.delete(stockCounts).where(eq(stockCounts.id, id));
    await db.delete(stockCountLines).where(eq(stockCountLines.variantId, variantId));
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

  it('counts a bin, shows the difference on submit and posts it as count movements once another admin approves', async () => {
    await api()
      .post('/v1/admin/inventory/counts')
      .set(bearer(shopper))
      .send({ scope: { kind: 'bin', bin } })
      .expect(403);
    await api()
      .post('/v1/admin/inventory/counts')
      .set(warehouse)
      .send({ scope: { kind: 'bin', bin: 'NO-SUCH-BIN' } })
      .expect(400);

    const opened = await api()
      .post('/v1/admin/inventory/counts')
      .set(warehouse)
      .send({ scope: { kind: 'bin', bin } })
      .expect(201);
    const id = opened.body.id as string;
    countIds.push(id);
    expect(opened.body).toMatchObject({ status: 'open', scope: { kind: 'bin', bin } });
    expect(opened.body.lines).toEqual([
      expect.objectContaining({
        variantId,
        sku,
        binLocation: bin,
        expected: 10,
        counted: null,
        difference: null,
      }),
    ]);

    // Nothing counted yet: cannot submit.
    await api().post(`/v1/admin/inventory/counts/${id}/submit`).set(warehouse).expect(400);

    await api()
      .put(`/v1/admin/inventory/counts/${id}/lines`)
      .set(warehouse)
      .send({ lines: [{ variantId, counted: 7 }] })
      .expect(200);
    const submitted = await api()
      .post(`/v1/admin/inventory/counts/${id}/submit`)
      .set(warehouse)
      .expect(200);
    expect(submitted.body.status).toBe('submitted');
    expect(submitted.body.lines[0]).toMatchObject({ counted: 7, difference: -3 });
    expect(await onHand()).toBe(10);

    // Counted quantities are frozen once submitted; only an admin other than the creator approves.
    await api()
      .put(`/v1/admin/inventory/counts/${id}/lines`)
      .set(warehouse)
      .send({ lines: [{ variantId, counted: 8 }] })
      .expect(409);
    await api().post(`/v1/admin/inventory/counts/${id}/approve`).set(warehouse).expect(403);

    const approved = await api()
      .post(`/v1/admin/inventory/counts/${id}/approve`)
      .set(adminA)
      .expect(200);
    expect(approved.body.status).toBe('approved');
    expect(approved.body.approvedBy).not.toBeNull();
    expect(approved.body.submittedBy).not.toBeNull();
    expect(approved.body.submittedBy).not.toBe(approved.body.approvedBy);
    expect(await onHand()).toBe(7);
    const moves = await db
      .select()
      .from(stockMovements)
      .where(and(eq(stockMovements.variantId, variantId), eq(stockMovements.type, 'count')));
    // The movement names who counted the line, and who approved.
    expect(moves.map((m) => [m.qty, m.refType, m.refId, m.actorId, m.approvedBy])).toEqual([
      [-3, 'stock_count', id, submitted.body.lines[0].countedBy, approved.body.approvedBy],
    ]);
    expect(submitted.body.lines[0].countedBy).not.toBe(approved.body.approvedBy);
    await api().post(`/v1/admin/inventory/counts/${id}/approve`).set(adminB).expect(409);
  });

  it('opens a category count, refuses the creator as approver, and can be cancelled', async () => {
    const opened = await api()
      .post('/v1/admin/inventory/counts')
      .set(adminA)
      .send({ scope: { kind: 'category', categoryId } })
      .expect(201);
    const id = opened.body.id as string;
    countIds.push(id);
    const mine = (opened.body.lines as { variantId: string; expected: number }[]).find(
      (l) => l.variantId === variantId,
    );
    expect(mine).toMatchObject({ expected: 7 });
    expect(opened.body.lines.length).toBeGreaterThan(1);

    // Lines left uncounted on submit are taken as unchanged. The warehouse counts, adminB submits.
    await api()
      .put(`/v1/admin/inventory/counts/${id}/lines`)
      .set(warehouse)
      .send({ lines: [{ variantId, counted: 7 }] })
      .expect(200);
    const submitted = await api()
      .post(`/v1/admin/inventory/counts/${id}/submit`)
      .set(adminB)
      .send({ uncountedAsExpected: true })
      .expect(200);
    expect(submitted.body.status).toBe('submitted');
    expect(submitted.body.submittedBy).not.toBeNull();
    // Neither the opener nor the submitter may approve; nor may anyone who entered a line.
    await api().post(`/v1/admin/inventory/counts/${id}/approve`).set(adminA).expect(409);
    await api().post(`/v1/admin/inventory/counts/${id}/approve`).set(adminB).expect(409);

    const listed = await api()
      .get('/v1/admin/inventory/counts')
      .set(warehouse)
      .query({ status: 'submitted' })
      .expect(200);
    expect((listed.body.items as { id: string }[]).map((c) => c.id)).toContain(id);

    const cancelled = await api()
      .post(`/v1/admin/inventory/counts/${id}/cancel`)
      .set(adminB)
      .expect(200);
    expect(cancelled.body.status).toBe('cancelled');
    expect(await onHand()).toBe(7);
  });
});
