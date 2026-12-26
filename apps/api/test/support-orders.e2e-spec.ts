import type { INestApplication } from '@nestjs/common';
import type {
  AdminOrderSummaryView,
  AdminOrderView,
  OrderView,
  PageView,
  RefundView,
  ReturnView,
} from '@kapda/catalog';
import { and, eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DRIZZLE } from '../src/db/db.module';
import type { Db } from '../src/db/db.module';
import { auditLog } from '../src/db/schema';
import { createTestApp } from './app';
import { bearer, deliverOrder, freshIp, signIn, staffSession } from './helpers';

const shopperPhone = '+919983000003';
const address = {
  name: 'Asha Rao',
  phone: '+919983000009',
  line1: '12 MG Road',
  city: 'Bengaluru',
  region: 'Karnataka',
  postalCode: '560001',
};

/** Phone series 99830. Owns the seeded olive co-ord: two cash orders, one delivered and returned. */
describe('support console: orders (T5.8, ADM-2)', () => {
  let app: INestApplication;
  let db: Db;
  let support: Record<string, string>;
  let supportId: string;
  let warehouse: Record<string, string>;
  let shopper: Record<string, string>;
  let first: OrderView;
  let second: OrderView;
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DRIZZLE);
    support = await staffSession(app, '+919983000001', 'support');
    supportId = (await api().get('/v1/me').set(support).expect(200)).body.id as string;
    warehouse = await staffSession(app, '+919983000002', 'warehouse');
    shopper = bearer((await signIn(app, shopperPhone)).accessToken);
    const product = (
      await api().get('/v1/products/olive-cotton-shirt-and-shorts-co-ord').expect(200)
    ).body as { variants: { id: string; inStock: boolean }[] };
    const variant = product.variants.find((v) => v.inStock)!;
    const addr = await api().post('/v1/me/addresses').set(shopper).send(address).expect(201);
    const place = async (quantity: number) => {
      await api().put(`/v1/cart/items/${variant.id}`).set(shopper).send({ quantity }).expect(200);
      return (
        await api()
          .post('/v1/orders')
          .set(shopper)
          .set('Idempotency-Key', randomUUID())
          .set('X-Forwarded-For', freshIp(26))
          .send({ addressId: addr.body.id, paymentMethod: 'cod' })
          .expect(201)
      ).body as OrderView;
    };
    first = await place(2);
    second = await place(1);
    await deliverOrder(app, warehouse, first.id);
  });

  afterAll(() => app.close());

  it('finds orders by number or by the shopper’s phone in any format, and filters by status', async () => {
    await api().get('/v1/admin/orders').set(warehouse).expect(403);
    await api().get('/v1/admin/orders').set(shopper).expect(403);

    const byNumber = (
      await api().get('/v1/admin/orders').set(support).query({ q: first.number }).expect(200)
    ).body as PageView<AdminOrderSummaryView>;
    expect(byNumber.total).toBe(1);
    expect(byNumber.items[0]).toMatchObject({
      id: first.id,
      number: first.number,
      status: 'delivered',
      paymentMethod: 'cod',
      total: first.totals.total,
      currency: 'INR',
      itemCount: 2,
      customer: { phone: shopperPhone, name: 'Asha Rao' },
    });

    const byPhone = (
      await api().get('/v1/admin/orders').set(support).query({ q: '99830 00003' }).expect(200)
    ).body as PageView<AdminOrderSummaryView>;
    expect(byPhone.items.map((o) => o.id).sort()).toEqual([first.id, second.id].sort());

    const placedOnly = (
      await api()
        .get('/v1/admin/orders')
        .set(support)
        .query({ q: shopperPhone, status: 'placed' })
        .expect(200)
    ).body as PageView<AdminOrderSummaryView>;
    expect(placedOnly.items.map((o) => o.id)).toEqual([second.id]);

    const abroad = (
      await api()
        .get('/v1/admin/orders')
        .set(support)
        .set('X-Market', 'AE')
        .query({ q: first.number })
        .expect(200)
    ).body as PageView<AdminOrderSummaryView>;
    expect(abroad.total).toBe(0);
    await api().get('/v1/admin/orders').set(support).query({ page: 0 }).expect(400);
  });

  it('shows one order with the customer, address, items, parcel and a timeline of its events', async () => {
    const res = await api().get(`/v1/admin/orders/${first.id}`).set(support).expect(200);
    const view = res.body as AdminOrderView;
    expect(view).toMatchObject({
      id: first.id,
      number: first.number,
      status: 'delivered',
      customer: { phone: shopperPhone, name: 'Asha Rao' },
      address: { name: 'Asha Rao', city: 'Bengaluru' },
    });
    expect(view.items).toHaveLength(1);
    expect(view.shipment?.status).toBe('delivered');
    expect(view.events.map((e) => e.toStatus)).toEqual([
      'placed',
      'packed',
      'shipped',
      'delivered',
    ]);
    expect(view.events[1]).toMatchObject({ fromStatus: 'placed', toStatus: 'packed' });
    expect(view.events[1]!.at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    await api().get(`/v1/admin/orders/${first.id}`).set(support).set('X-Market', 'AE').expect(404);
    await api().get(`/v1/admin/orders/${first.id}`).set(warehouse).expect(403);
    await api().get('/v1/admin/orders/not-a-uuid').set(support).expect(404);
  });

  it('raises a return on the shopper’s behalf, which the shopper then sees on the order', async () => {
    const itemId = first.items[0]!.id;
    await api()
      .post(`/v1/admin/orders/${first.id}/returns`)
      .set(warehouse)
      .send({ kind: 'return', reason: 'size_fit', items: [{ orderItemId: itemId, quantity: 1 }] })
      .expect(403);
    await api()
      .post(`/v1/admin/orders/${second.id}/returns`)
      .set(support)
      .send({
        kind: 'return',
        reason: 'size_fit',
        items: [{ orderItemId: second.items[0]!.id, quantity: 1 }],
      })
      .expect(409);
    const res = await api()
      .post(`/v1/admin/orders/${first.id}/returns`)
      .set(support)
      .send({
        kind: 'return',
        reason: 'size_fit',
        note: 'Shopper called: too small',
        items: [{ orderItemId: itemId, quantity: 1 }],
      })
      .expect(201);
    const ret = res.body as ReturnView;
    expect(ret).toMatchObject({ kind: 'return', status: 'requested', reason: 'size_fit' });
    expect(ret.items).toEqual([
      { orderItemId: itemId, quantity: 1, replacementVariantId: null, condition: null },
    ]);
    const mine = (await api().get(`/v1/orders/${first.id}`).set(shopper).expect(200))
      .body as OrderView;
    expect(mine.status).toBe('return_requested');
    expect(mine.returns[0]!.id).toBe(ret.id);
    const audit = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.entityId, ret.id), eq(auditLog.action, 'return.request')));
    expect(audit).toHaveLength(1);
    expect(audit[0]!.actorId).toBe(supportId);
  });

  it('records a goodwill refund with a reason, never more than the order is worth, and audits it', async () => {
    const tooMuch = await api()
      .post(`/v1/admin/orders/${first.id}/refunds`)
      .set(support)
      .send({ amount: first.totals.total + 1, reason: 'Late delivery' })
      .expect(409);
    expect(tooMuch.body.reason).toBe('amount_exceeds_order');
    await api()
      .post(`/v1/admin/orders/${first.id}/refunds`)
      .set(support)
      .send({ amount: 0, reason: 'x' })
      .expect(400);
    await api()
      .post(`/v1/admin/orders/${first.id}/refunds`)
      .set(warehouse)
      .send({ amount: 10000, reason: 'Late delivery' })
      .expect(403);
    const res = await api()
      .post(`/v1/admin/orders/${first.id}/refunds`)
      .set(support)
      .send({ amount: 10000, reason: 'Late delivery' })
      .expect(201);
    const refund = res.body as RefundView;
    // A cash order has nothing to send back to a card: the shopper is asked for bank details.
    expect(refund).toMatchObject({
      amount: 10000,
      currency: 'INR',
      method: 'bank',
      status: 'pending',
      needsPayoutDetails: true,
      returnId: null,
    });
    const mine = (await api().get(`/v1/orders/${first.id}`).set(shopper).expect(200))
      .body as OrderView;
    expect(mine.refunds.some((r) => r.id === refund.id)).toBe(true);
    const detail = (await api().get(`/v1/admin/orders/${first.id}`).set(support).expect(200))
      .body as AdminOrderView;
    expect(detail.refunds.some((r) => r.id === refund.id)).toBe(true);
    const audit = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.entityId, refund.id), eq(auditLog.action, 'order.refund')));
    expect(audit).toHaveLength(1);
    expect(audit[0]!.after).toMatchObject({ amount: 10000, reason: 'Late delivery' });
  });
});
