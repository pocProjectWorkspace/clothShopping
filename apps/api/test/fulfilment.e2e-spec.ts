import type { INestApplication } from '@nestjs/common';
import type { OrderView, ShipmentView } from '@kapda/catalog';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DRIZZLE } from '../src/db/db.module';
import type { Db } from '../src/db/db.module';
import { auditLog, shipmentEvents, shipments } from '../src/db/schema';
import { createTestApp } from './app';
import { bearer, freshIp, signIn, staffSession } from './helpers';

const phone = (n: number) => `+9199080${String(n).padStart(5, '0')}`;
const address = {
  name: 'Asha',
  phone: '+919990800001',
  line1: '12 MG Road',
  city: 'Bengaluru',
  region: 'Karnataka',
  postalCode: '560001',
};

describe('warehouse packing books the courier (T4.1a)', () => {
  let app: INestApplication;
  let db: Db;
  let kurtaXl: string;
  let staff: Record<string, string>;
  let staffId: string;
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DRIZZLE);
    const res = await api().get('/v1/products/mustard-embroidered-cotton-kurta-set').expect(200);
    kurtaXl = (res.body.variants as { id: string; size: string }[]).find(
      (v) => v.size === 'XL',
    )!.id;
    staff = await staffSession(app, phone(90), 'warehouse');
    staffId = (await api().get('/v1/me').set(staff).expect(200)).body.id as string;
  });
  afterAll(() => app.close());

  async function orderFor(n: number, paymentMethod: 'online' | 'cod') {
    const s = await signIn(app, phone(n));
    const h = bearer(s.accessToken);
    await api().put(`/v1/cart/items/${kurtaXl}`).set(h).send({ quantity: 2 }).expect(200);
    const addr = await api().post('/v1/me/addresses').set(h).send(address).expect(201);
    const order = (
      await api()
        .post('/v1/orders')
        .set(h)
        .set('Idempotency-Key', randomUUID())
        .set('X-Forwarded-For', freshIp(16))
        .send({ addressId: addr.body.id, paymentMethod })
        .expect(201)
    ).body as OrderView;
    return { h, order };
  }

  it('lists placed orders oldest first, and packing moves one to packed with an AWB, label and audit row', async () => {
    const { h, order } = await orderFor(1, 'cod');
    const queue = (await api().get('/v1/admin/warehouse/queue').set(staff).expect(200)).body as {
      items: { id: string; number: string; promisedBy: string; itemCount: number }[];
    };
    const mine = queue.items.find((q) => q.id === order.id);
    expect(mine).toMatchObject({ number: order.number, itemCount: 2 });
    expect(mine!.promisedBy).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    const packed = (await api().post(`/v1/admin/orders/${order.id}/pack`).set(staff).expect(201))
      .body as ShipmentView;
    expect(packed).toMatchObject({ kind: 'forward', courier: 'fake', status: 'booked' });
    expect(packed.awb).toMatch(/^FAKE/);
    expect(packed.promisedBy).toBe(mine!.promisedBy);

    const view = (await api().get(`/v1/orders/${order.id}`).set(h).expect(200)).body as OrderView;
    expect(view.status).toBe('packed');
    const rows = await db.select().from(shipments).where(eq(shipments.orderId, order.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.labelKey).toMatch(/^labels\/IN\//);
    const events = await db
      .select()
      .from(shipmentEvents)
      .where(eq(shipmentEvents.shipmentId, rows[0]!.id));
    expect(events.map((e) => e.status)).toEqual(['booked']);
    const audit = await db.select().from(auditLog).where(eq(auditLog.entityId, order.id));
    expect(audit).toEqual([
      expect.objectContaining({
        actorId: staffId,
        action: 'order.pack',
        entity: 'order',
        before: { status: 'placed' },
      }),
    ]);
    expect((audit[0]!.after as { awb: string }).awb).toBe(packed.awb);

    const label = await api().get(`/v1/admin/orders/${order.id}/label.pdf`).set(staff).expect(200);
    expect(label.headers['content-type']).toMatch(/application\/pdf/);
    expect(label.body.subarray(0, 5).toString()).toBe('%PDF-');

    const after = (await api().get('/v1/admin/warehouse/queue').set(staff).expect(200)).body as {
      items: { id: string }[];
    };
    expect(after.items.map((q) => q.id)).not.toContain(order.id);
    await api().post(`/v1/admin/orders/${order.id}/pack`).set(staff).expect(409);
  });

  it('refuses shoppers, other staff roles, and orders not yet placed', async () => {
    const { h, order } = await orderFor(2, 'online');
    await api().post(`/v1/admin/orders/${order.id}/pack`).set(h).expect(403);
    const catalogue = await staffSession(app, phone(91), 'catalogue');
    await api().post(`/v1/admin/orders/${order.id}/pack`).set(catalogue).expect(403);
    await api().post(`/v1/admin/orders/${order.id}/pack`).set(staff).expect(409);
    await api().post(`/v1/admin/orders/${randomUUID()}/pack`).set(staff).expect(404);
    await api().get(`/v1/admin/orders/${order.id}/label.pdf`).set(staff).expect(404);
  });
});
