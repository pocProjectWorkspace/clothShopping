import type { INestApplication } from '@nestjs/common';
import type { OrderView, ShipmentView } from '@kapda/catalog';
import { and, eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { FakeCourierProvider, signFakeCourierWebhook } from '../src/courier/fake-courier.provider';
import { DRIZZLE } from '../src/db/db.module';
import type { Db } from '../src/db/db.module';
import {
  auditLog,
  orderEvents,
  refunds,
  shipments,
  stockLevels,
  stockReservations,
} from '../src/db/schema';
import { InventoryService } from '../src/inventory/inventory.service';
import { createTestApp } from './app';
import { bearer, freshIp, signIn, staffSession } from './helpers';

const phone = (n: number) => `+9199090${String(n).padStart(5, '0')}`;
const address = {
  name: 'Asha',
  phone: '+919990900001',
  line1: '12 MG Road',
  city: 'Bengaluru',
  region: 'Karnataka',
  postalCode: '560001',
};

describe('cancellation before dispatch (T4.2)', () => {
  let app: INestApplication;
  let db: Db;
  let kurtaXxl: string;
  let warehouseId: string;
  let warehouse: Record<string, string>;
  let support: Record<string, string>;
  let supportId: string;
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DRIZZLE);
    const res = await api().get('/v1/products/mustard-embroidered-cotton-kurta-set').expect(200);
    kurtaXxl = (res.body.variants as { id: string; size: string }[]).find(
      (v) => v.size === 'XXL',
    )!.id;
    warehouseId = (await app.get(InventoryService).warehouseFor('IN')).id;
    warehouse = await staffSession(app, phone(90), 'warehouse');
    support = await staffSession(app, phone(91), 'support');
    supportId = (await api().get('/v1/me').set(support).expect(200)).body.id as string;
  });
  afterAll(() => app.close());

  async function orderFor(n: number, paymentMethod: 'online' | 'cod') {
    const s = await signIn(app, phone(n));
    const h = bearer(s.accessToken);
    await api().put(`/v1/cart/items/${kurtaXxl}`).set(h).send({ quantity: 1 }).expect(200);
    const addr = await api().post('/v1/me/addresses').set(h).send(address).expect(201);
    const order = (
      await api()
        .post('/v1/orders')
        .set(h)
        .set('Idempotency-Key', randomUUID())
        .set('X-Forwarded-For', freshIp(17))
        .send({ addressId: addr.body.id, paymentMethod })
        .expect(201)
    ).body as OrderView;
    return { h, order };
  }

  const reserved = async () =>
    (
      await db
        .select()
        .from(stockLevels)
        .where(and(eq(stockLevels.variantId, kurtaXxl), eq(stockLevels.warehouseId, warehouseId)))
    )[0]!.reserved;

  const view = async (h: Record<string, string>, id: string) =>
    (await api().get(`/v1/orders/${id}`).set(h).expect(200)).body as OrderView;

  it('a shopper cancels a placed cash order: stock is released and nothing is refunded', async () => {
    const before = await reserved();
    const { h, order } = await orderFor(1, 'cod');
    expect(await reserved()).toBe(before + 1);
    expect((await view(h, order.id)).canCancel).toBe(true);

    const res = await api()
      .post(`/v1/orders/${order.id}/cancel`)
      .set(h)
      .send({ reason: 'Ordered the wrong size' })
      .expect(200);
    const cancelled = res.body as OrderView;
    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.canCancel).toBe(false);
    expect(cancelled.refunds).toEqual([]);
    expect(await reserved()).toBe(before);
    const holds = await db
      .select()
      .from(stockReservations)
      .where(eq(stockReservations.orderId, order.id));
    expect(holds.map((r) => r.status)).toEqual(['released']);
    const events = await db.select().from(orderEvents).where(eq(orderEvents.orderId, order.id));
    expect(events.at(-1)).toMatchObject({
      toStatus: 'cancelled',
      reason: 'Ordered the wrong size',
    });

    await api().post(`/v1/orders/${order.id}/cancel`).set(h).send({}).expect(409);
  });

  it('a prepaid order that is cancelled starts a refund to the original method', async () => {
    const { h, order } = await orderFor(2, 'online');
    const intent = (await api().post(`/v1/orders/${order.id}/pay`).set(h).expect(201)).body as {
      providerOrderId: string;
    };
    await api().post(`/v1/dev/payments/${intent.providerOrderId}/capture`).expect(200);
    expect((await view(h, order.id)).status).toBe('placed');

    const cancelled = (
      await api().post(`/v1/orders/${order.id}/cancel`).set(h).send({}).expect(200)
    ).body as OrderView;
    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.refunds).toEqual([
      expect.objectContaining({
        amount: order.totals.total,
        currency: 'INR',
        method: 'original',
        // The refunds worker may already have sent it to the gateway; either way it is owed.
        status: expect.stringMatching(/^(pending|processing)$/),
      }),
    ]);
    const rows = await db.select().from(refunds).where(eq(refunds.orderId, order.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.paymentId).not.toBeNull();
  });

  it('a packed order can still be cancelled: the courier booking is withdrawn', async () => {
    const { h, order } = await orderFor(3, 'cod');
    const packed = (
      await api().post(`/v1/admin/orders/${order.id}/pack`).set(warehouse).expect(201)
    ).body as ShipmentView;
    const cancelled = (
      await api().post(`/v1/orders/${order.id}/cancel`).set(h).send({}).expect(200)
    ).body as OrderView;
    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.shipment).toMatchObject({ awb: packed.awb, status: 'cancelled' });
    expect(app.get(FakeCourierProvider).cancellations).toContain(packed.awb);
    const row = (await db.select().from(shipments).where(eq(shipments.awb, packed.awb)))[0]!;
    expect(row.status).toBe('cancelled');
  });

  it('refuses another shopper, and an order that has already left', async () => {
    const { h, order } = await orderFor(4, 'cod');
    const other = bearer((await signIn(app, phone(5))).accessToken);
    await api().post(`/v1/orders/${order.id}/cancel`).set(other).send({}).expect(404);

    const packed = (
      await api().post(`/v1/admin/orders/${order.id}/pack`).set(warehouse).expect(201)
    ).body as ShipmentView;
    const raw = JSON.stringify({
      id: `scan_${randomUUID()}`,
      awb: packed.awb,
      status: 'picked_up',
    });
    await api()
      .post('/v1/webhooks/courier/fake')
      .set('Content-Type', 'application/json')
      .set('X-Fake-Signature', signFakeCourierWebhook(raw))
      .send(raw)
      .expect(200);
    expect((await view(h, order.id)).canCancel).toBe(false);
    await api().post(`/v1/orders/${order.id}/cancel`).set(h).send({}).expect(409);
    await api()
      .post(`/v1/admin/orders/${order.id}/cancel`)
      .set(support)
      .send({ reason: 'Customer asked' })
      .expect(409);
  });

  it('support cancels on the shopper’s behalf with a reason, and it is audited', async () => {
    const { h, order } = await orderFor(6, 'cod');
    await api().post(`/v1/admin/orders/${order.id}/cancel`).set(support).send({}).expect(400);
    await api()
      .post(`/v1/admin/orders/${order.id}/cancel`)
      .set(warehouse)
      .send({ reason: 'x' })
      .expect(403);
    const res = await api()
      .post(`/v1/admin/orders/${order.id}/cancel`)
      .set(support)
      .send({ reason: 'Customer called to cancel' })
      .expect(200);
    expect(res.body).toMatchObject({ id: order.id, status: 'cancelled' });
    expect((await view(h, order.id)).status).toBe('cancelled');
    const audit = await db.select().from(auditLog).where(eq(auditLog.entityId, order.id));
    expect(audit).toEqual([
      expect.objectContaining({
        actorId: supportId,
        action: 'order.cancel',
        entity: 'order',
        before: { status: 'placed' },
        after: { status: 'cancelled', reason: 'Customer called to cancel' },
      }),
    ]);
  });
});
