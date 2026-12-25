import type { INestApplication } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DRIZZLE } from '../src/db/db.module';
import type { Db } from '../src/db/db.module';
import { stockAlerts, stockLevels, stockMovements, variants } from '../src/db/schema';
import { InventoryService } from '../src/inventory/inventory.service';
import { StockAlertsService } from '../src/inventory/stock-alerts.service';
import { FakeEmailProvider } from '../src/notifications/channels';
import { createTestApp } from './app';
import { bearer, signIn, staffSession } from './helpers';

/** Phone series 99780. Adds its own variant to the charcoal chinos and moves its stock with adjustments. */
describe('low-stock and out-of-stock alerts (T5.6a, STK-10)', () => {
  let app: INestApplication;
  let db: Db;
  let inventory: InventoryService;
  let alerts: StockAlertsService;
  let email: FakeEmailProvider;
  let warehouse: Record<string, string>;
  let shopper: string;
  let warehouseId: string;
  let variantId: string;
  const stamp = Date.now().toString(36);
  const sku = `ALERT-${stamp}`;
  const api = () => request(app.getHttpServer());

  const adjust = (delta: number) =>
    db.transaction((tx) =>
      inventory.adjust(tx, { warehouseId, variantId, delta, reason: 'test', actorId: null }),
    );
  const mine = async (status?: 'open' | 'resolved') => {
    const res = await api()
      .get('/v1/admin/inventory/alerts')
      .set(warehouse)
      .query(status ? { status } : {})
      .expect(200);
    return (
      res.body.items as {
        variantId: string;
        kind: string;
        resolvedAt: string | null;
        sku: string;
      }[]
    ).filter((a) => a.variantId === variantId);
  };
  const emailsAboutMe = () => email.sent.filter((m) => m.text.includes(sku));

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DRIZZLE);
    inventory = app.get(InventoryService);
    alerts = app.get(StockAlertsService);
    email = app.get(FakeEmailProvider);
    const catalogue = await staffSession(app, '+919978000001', 'catalogue');
    warehouse = await staffSession(app, '+919978000002', 'warehouse');
    shopper = (await signIn(app, '+919978000003')).accessToken;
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
      .send({ sku, size: sibling.size, colour: sibling.colour, weightG: 400, position: 94 })
      .expect(201);
    variantId = (created.body.variants as { sku: string; id: string }[]).find(
      (v) => v.sku === sku,
    )!.id;
    await db.transaction((tx) =>
      inventory.receive(tx, { warehouseId, variantId, qty: 10, unitCost: 20000, actorId: null }),
    );
    await api()
      .put(`/v1/admin/inventory/levels/${variantId}`)
      .set(warehouse)
      .send({ reorderPoint: 4, reorderQty: 20 })
      .expect(200);
  });

  afterAll(async () => {
    await db.delete(stockAlerts).where(eq(stockAlerts.variantId, variantId));
    await db.delete(stockMovements).where(eq(stockMovements.variantId, variantId));
    await db.delete(stockLevels).where(eq(stockLevels.variantId, variantId));
    await db.delete(variants).where(eq(variants.id, variantId));
    await app.close();
  });

  it('opens a low alert once when stock falls to the reorder point, emails it, and resolves it when stock recovers', async () => {
    await api().get('/v1/admin/inventory/alerts').set(bearer(shopper)).expect(403);

    // Plenty of stock: nothing to say.
    await alerts.sweep('IN');
    expect(await mine('open')).toEqual([]);

    // Down to the reorder point.
    await adjust(-6);
    const opened = await alerts.sweep('IN');
    expect(opened.opened).toBeGreaterThanOrEqual(1);
    expect(await mine('open')).toEqual([
      expect.objectContaining({ kind: 'low', sku, resolvedAt: null }),
    ]);
    const firstMail = emailsAboutMe();
    expect(firstMail).toHaveLength(1);
    expect(firstMail[0]).toMatchObject({ to: 'warehouse@example.com', market: 'IN' });
    expect(firstMail[0]!.subject).toMatch(/stock/i);

    // Sweeping again neither duplicates the alert nor repeats the email.
    await alerts.sweep('IN');
    expect(await mine('open')).toHaveLength(1);
    expect(emailsAboutMe()).toHaveLength(1);

    // Nothing left: an out alert joins the low one.
    await adjust(-4);
    await alerts.sweep('IN');
    expect((await mine('open')).map((a) => a.kind).sort()).toEqual(['low', 'out']);
    expect(emailsAboutMe()).toHaveLength(2);

    // Stock comes back: both close and stay on record.
    await db.transaction((tx) =>
      inventory.receive(tx, { warehouseId, variantId, qty: 20, unitCost: 20000, actorId: null }),
    );
    const resolved = await alerts.sweep('IN');
    expect(resolved.resolved).toBeGreaterThanOrEqual(2);
    expect(await mine('open')).toEqual([]);
    expect((await mine('resolved')).map((a) => a.kind).sort()).toEqual(['low', 'out']);
    expect(emailsAboutMe()).toHaveLength(2);

    const rows = await db
      .select()
      .from(stockAlerts)
      .where(and(eq(stockAlerts.variantId, variantId), eq(stockAlerts.warehouseId, warehouseId)));
    expect(rows.every((r) => r.resolvedAt !== null && r.emailedAt !== null)).toBe(true);
  });
});
