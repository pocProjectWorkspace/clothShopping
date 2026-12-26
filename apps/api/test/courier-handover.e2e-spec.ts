import type { INestApplication } from '@nestjs/common';
import type {
  CourierHandoverView,
  HandoverParcelView,
  OrderView,
  ShipmentView,
} from '@kapda/catalog';
import { and, eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DRIZZLE } from '../src/db/db.module';
import type { Db } from '../src/db/db.module';
import { auditLog } from '../src/db/schema';
import { createTestApp } from './app';
import { bearer, freshIp, signIn, staffSession } from './helpers';

const address = {
  name: 'Asha',
  phone: '+919982000009',
  line1: '12 MG Road',
  city: 'Bengaluru',
  region: 'Karnataka',
  postalCode: '560001',
};

/** Phone series 99820. Owns the seeded men's linen kurta: one unit is ordered, packed and handed over. */
describe('courier handover (T5.7b, FUL-1)', () => {
  let app: INestApplication;
  let db: Db;
  let warehouse: Record<string, string>;
  let warehouseId: string;
  let support: Record<string, string>;
  let shopper: Record<string, string>;
  let order: OrderView;
  let parcel: ShipmentView;
  let handoverId: string;
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DRIZZLE);
    warehouse = await staffSession(app, '+919982000001', 'warehouse');
    warehouseId = (await api().get('/v1/me').set(warehouse).expect(200)).body.id as string;
    support = await staffSession(app, '+919982000002', 'support');
    shopper = bearer((await signIn(app, '+919982000003')).accessToken);
    const product = (await api().get('/v1/products/beige-linen-kurta-men').expect(200)).body as {
      variants: { id: string; inStock: boolean }[];
    };
    const variant = product.variants.find((v) => v.inStock)!;
    await api().put(`/v1/cart/items/${variant.id}`).set(shopper).send({ quantity: 1 }).expect(200);
    const addr = await api().post('/v1/me/addresses').set(shopper).send(address).expect(201);
    order = (
      await api()
        .post('/v1/orders')
        .set(shopper)
        .set('Idempotency-Key', randomUUID())
        .set('X-Forwarded-For', freshIp(25))
        .send({ addressId: addr.body.id, paymentMethod: 'cod' })
        .expect(201)
    ).body as OrderView;
    parcel = (await api().post(`/v1/admin/orders/${order.id}/pack`).set(warehouse).expect(201))
      .body as ShipmentView;
  });

  afterAll(() => app.close());

  it('lists packed parcels waiting for the courier, with the cash to collect', async () => {
    await api().get('/v1/admin/warehouse/handover').set(support).expect(403);
    const res = await api().get('/v1/admin/warehouse/handover').set(warehouse).expect(200);
    const mine = (res.body.items as HandoverParcelView[]).find((p) => p.shipmentId === parcel.id);
    expect(mine).toMatchObject({
      orderId: order.id,
      number: order.number,
      courier: parcel.courier,
      awb: parcel.awb,
      paymentMethod: 'cod',
      codAmount: order.totals.total,
      currency: 'INR',
    });
    const abroad = await api()
      .get('/v1/admin/warehouse/handover')
      .set(warehouse)
      .set('X-Market', 'AE')
      .expect(200);
    expect(
      (abroad.body.items as HandoverParcelView[]).some((p) => p.shipmentId === parcel.id),
    ).toBe(false);
  });

  it('records the manifest once, leaves the order packed until the courier scans it, and audits it', async () => {
    await api()
      .post('/v1/admin/warehouse/handover')
      .set(warehouse)
      .set('X-Market', 'AE')
      .send({ shipmentIds: [parcel.id] })
      .expect(409);
    const res = await api()
      .post('/v1/admin/warehouse/handover')
      .set(warehouse)
      .send({ shipmentIds: [parcel.id] })
      .expect(201);
    const manifest = res.body as CourierHandoverView;
    handoverId = manifest.id;
    expect(manifest).toMatchObject({
      courier: parcel.courier,
      parcelCount: 1,
      handedBy: warehouseId,
      parcels: [{ shipmentId: parcel.id, awb: parcel.awb, number: order.number }],
    });
    expect(manifest.handedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);

    const view = (await api().get(`/v1/orders/${order.id}`).set(shopper).expect(200))
      .body as OrderView;
    expect(view.status).toBe('packed');
    const pending = (await api().get('/v1/admin/warehouse/handover').set(warehouse).expect(200))
      .body.items as HandoverParcelView[];
    expect(pending.some((p) => p.shipmentId === parcel.id)).toBe(false);

    const again = await api()
      .post('/v1/admin/warehouse/handover')
      .set(warehouse)
      .send({ shipmentIds: [parcel.id] })
      .expect(409);
    expect(again.body.reason).toBe('not_awaiting_handover');

    const audit = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.entityId, manifest.id), eq(auditLog.action, 'shipment.handover')));
    expect(audit).toHaveLength(1);
    expect(audit[0]!.actorId).toBe(warehouseId);
  });

  it('serves the manifest for printing to its own market only', async () => {
    const res = await api()
      .get(`/v1/admin/warehouse/handovers/${handoverId}`)
      .set(warehouse)
      .expect(200);
    expect(res.body).toMatchObject({ id: handoverId, parcelCount: 1 });
    expect((res.body as CourierHandoverView).parcels[0]!.awb).toBe(parcel.awb);
    await api()
      .get(`/v1/admin/warehouse/handovers/${handoverId}`)
      .set(warehouse)
      .set('X-Market', 'AE')
      .expect(404);
    await api().get(`/v1/admin/warehouse/handovers/${handoverId}`).set(support).expect(403);
  });
});
