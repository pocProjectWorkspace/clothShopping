import type { INestApplication } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DRIZZLE } from '../src/db/db.module';
import type { Db } from '../src/db/db.module';
import {
  auditLog,
  purchaseOrderLines,
  purchaseOrders,
  suppliers,
  variants,
} from '../src/db/schema';
import { createTestApp } from './app';
import { bearer, signIn, staffSession } from './helpers';

/** Phone series 99760. Adds its own variant to the charcoal chinos; never moves stock. */
describe('suppliers and purchase orders (T5.4a, STK-5)', () => {
  let app: INestApplication;
  let db: Db;
  let warehouse: Record<string, string>;
  let admin: Record<string, string>;
  let shopper: string;
  let variantId: string;
  let supplierId: string;
  const stamp = Date.now().toString(36);
  const sku = `PO-${stamp}`;
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DRIZZLE);
    const catalogue = await staffSession(app, '+919976000001', 'catalogue');
    warehouse = await staffSession(app, '+919976000002', 'warehouse');
    admin = await staffSession(app, '+919976000003', 'admin');
    shopper = (await signIn(app, '+919976000004')).accessToken;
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
      .send({ sku, size: sibling.size, colour: sibling.colour, weightG: 400, position: 96 })
      .expect(201);
    variantId = (created.body.variants as { sku: string; id: string }[]).find(
      (v) => v.sku === sku,
    )!.id;
  });

  afterAll(async () => {
    await db.delete(purchaseOrderLines).where(eq(purchaseOrderLines.variantId, variantId));
    if (supplierId) {
      await db.delete(purchaseOrders).where(eq(purchaseOrders.supplierId, supplierId));
      await db.delete(suppliers).where(eq(suppliers.id, supplierId));
    }
    await db.delete(variants).where(eq(variants.id, variantId));
    await app.close();
  });

  it('creates, lists and edits a supplier with an audit row', async () => {
    const body = {
      name: `Loom Works ${stamp}`,
      contact: {
        person: 'A. Buyer',
        email: 'orders@example.com',
        phone: '+910000000000',
        address: 'Tiruppur',
      },
      taxId: '33AAAAA0000A1Z5',
    };
    await api().post('/v1/admin/inventory/suppliers').set(bearer(shopper)).send(body).expect(403);
    await api().post('/v1/admin/inventory/suppliers').set(warehouse).send({ name: '' }).expect(400);

    const created = await api()
      .post('/v1/admin/inventory/suppliers')
      .set(warehouse)
      .send(body)
      .expect(201);
    supplierId = created.body.id;
    expect(created.body).toMatchObject({ ...body, currency: 'INR', active: true });

    const listed = await api().get('/v1/admin/inventory/suppliers').set(warehouse).expect(200);
    expect((listed.body.items as { id: string }[]).map((s) => s.id)).toContain(supplierId);

    const patched = await api()
      .patch(`/v1/admin/inventory/suppliers/${supplierId}`)
      .set(warehouse)
      .send({ name: `Loom Works ${stamp} Ltd`, active: false })
      .expect(200);
    expect(patched.body).toMatchObject({ name: `Loom Works ${stamp} Ltd`, active: false });
    // Inactive suppliers drop out of the default list but stay reachable.
    const active = await api().get('/v1/admin/inventory/suppliers').set(warehouse).expect(200);
    expect((active.body.items as { id: string }[]).map((s) => s.id)).not.toContain(supplierId);
    const all = await api()
      .get('/v1/admin/inventory/suppliers')
      .set(warehouse)
      .query({ all: 'true' })
      .expect(200);
    expect((all.body.items as { id: string }[]).map((s) => s.id)).toContain(supplierId);
    await api()
      .patch(`/v1/admin/inventory/suppliers/${supplierId}`)
      .set(warehouse)
      .send({ active: true })
      .expect(200);

    const audits = await db.select().from(auditLog).where(eq(auditLog.entityId, supplierId));
    expect(audits.map((a) => a.action).sort()).toEqual([
      'supplier.create',
      'supplier.update',
      'supplier.update',
    ]);
  });

  it('drafts a purchase order, prices it on the server, sends it and cancels it', async () => {
    await api()
      .post('/v1/admin/inventory/purchase-orders')
      .set(warehouse)
      .send({ supplierId, lines: [] })
      .expect(400);
    await api()
      .post('/v1/admin/inventory/purchase-orders')
      .set(warehouse)
      .send({ supplierId, lines: [{ variantId, qtyOrdered: 0, unitCost: 45000 }] })
      .expect(400);
    await api()
      .post('/v1/admin/inventory/purchase-orders')
      .set(warehouse)
      .send({
        supplierId: '00000000-0000-7000-8000-000000000000',
        lines: [{ variantId, qtyOrdered: 20, unitCost: 45000 }],
      })
      .expect(404);

    const created = await api()
      .post('/v1/admin/inventory/purchase-orders')
      .set(warehouse)
      .send({
        supplierId,
        expectedAt: '2027-01-15',
        lines: [{ variantId, qtyOrdered: 20, unitCost: 45000 }],
      })
      .expect(201);
    const id = created.body.id as string;
    expect(created.body.number).toMatch(/^PO-IN-\d{6}$/);
    expect(created.body).toMatchObject({
      status: 'draft',
      supplierId,
      supplierName: `Loom Works ${stamp} Ltd`,
      currency: 'INR',
      expectedAt: '2027-01-15',
      totalCost: 900000,
      lines: [{ variantId, sku, qtyOrdered: 20, qtyReceived: 0, unitCost: 45000 }],
    });

    // Lines can change while draft; the total follows.
    const edited = await api()
      .patch(`/v1/admin/inventory/purchase-orders/${id}`)
      .set(warehouse)
      .send({ lines: [{ variantId, qtyOrdered: 30, unitCost: 44000 }], expectedAt: '2027-01-20' })
      .expect(200);
    expect(edited.body).toMatchObject({ totalCost: 1320000, expectedAt: '2027-01-20' });
    expect(edited.body.lines).toHaveLength(1);

    // Another market's warehouse cannot see or touch it (one database locally; separate ones in production).
    for (const call of [
      api().patch(`/v1/admin/inventory/purchase-orders/${id}`).send({ expectedAt: '2027-03-01' }),
      api().post(`/v1/admin/inventory/purchase-orders/${id}/send`),
      api().post(`/v1/admin/inventory/purchase-orders/${id}/cancel`),
      api().get(`/v1/admin/inventory/purchase-orders/${id}`),
    ]) {
      await call.set(warehouse).set('X-Market', 'AE').expect(404);
    }
    expect(
      (await api().get(`/v1/admin/inventory/purchase-orders/${id}`).set(warehouse).expect(200))
        .body,
    ).toMatchObject({ status: 'draft', expectedAt: '2027-01-20' });

    const sent = await api()
      .post(`/v1/admin/inventory/purchase-orders/${id}/send`)
      .set(warehouse)
      .expect(200);
    expect(sent.body.status).toBe('sent');
    await api()
      .patch(`/v1/admin/inventory/purchase-orders/${id}`)
      .set(warehouse)
      .send({ expectedAt: '2027-02-01' })
      .expect(409);
    await api().post(`/v1/admin/inventory/purchase-orders/${id}/send`).set(warehouse).expect(409);

    const listed = await api()
      .get('/v1/admin/inventory/purchase-orders')
      .set(admin)
      .query({ status: 'sent' })
      .expect(200);
    expect(
      (listed.body.items as { id: string; lineCount: number }[]).find((p) => p.id === id),
    ).toMatchObject({
      lineCount: 1,
    });
    const fetched = await api()
      .get(`/v1/admin/inventory/purchase-orders/${id}`)
      .set(warehouse)
      .expect(200);
    expect(fetched.body.lines[0]).toMatchObject({ sku, qtyOrdered: 30 });
    await api().get(`/v1/admin/inventory/purchase-orders/${id}`).set(bearer(shopper)).expect(403);

    const cancelled = await api()
      .post(`/v1/admin/inventory/purchase-orders/${id}/cancel`)
      .set(warehouse)
      .expect(200);
    expect(cancelled.body.status).toBe('cancelled');
    await api().post(`/v1/admin/inventory/purchase-orders/${id}/cancel`).set(warehouse).expect(409);

    const audits = await db.select().from(auditLog).where(eq(auditLog.entityId, id));
    expect(audits.map((a) => a.action).sort()).toEqual([
      'purchase_order.cancel',
      'purchase_order.create',
      'purchase_order.send',
      'purchase_order.update',
    ]);
  });
});
