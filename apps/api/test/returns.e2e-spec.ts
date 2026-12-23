import type { INestApplication } from '@nestjs/common';
import type { AdminReturnView, InvoiceView, OrderView, ReturnView } from '@kapda/catalog';
import { and, eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { FakeCourierProvider } from '../src/courier/fake-courier.provider';
import { DRIZZLE } from '../src/db/db.module';
import type { Db } from '../src/db/db.module';
import { auditLog, stockLevels, stockMovements } from '../src/db/schema';
import { DOCUMENT_STORAGE } from '../src/documents/document-storage';
import type { DocumentStorage } from '../src/documents/document-storage';
import { createTestApp } from './app';
import { InventoryService } from '../src/inventory/inventory.service';
import { OrderClosingService } from '../src/returns/order-closing.service';
import { bearer, courierScan, deliverOrder, freshIp, signIn, staffSession } from './helpers';

const phone = (n: number) => `+9199120${String(n).padStart(5, '0')}`;
const address = {
  name: 'Asha',
  phone: '+919991200001',
  line1: '12 MG Road',
  city: 'Bengaluru',
  region: 'Karnataka',
  postalCode: '560001',
};
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

describe('return and exchange requests (T4.3a)', () => {
  let app: INestApplication;
  let coordM: string;
  let coordL: string;
  let warehouse: Record<string, string>;
  let support: Record<string, string>;
  let db: Db;
  let warehouseId: string;
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    const res = await api().get('/v1/products/lavender-linen-co-ord-set').expect(200);
    const variants = res.body.variants as { id: string; size: string }[];
    coordM = variants.find((v) => v.size === 'M')!.id;
    coordL = variants.find((v) => v.size === 'L')!.id;
    warehouse = await staffSession(app, phone(90), 'warehouse');
    support = await staffSession(app, phone(91), 'support');
    db = app.get(DRIZZLE);
    warehouseId = (await app.get(InventoryService).warehouseFor('IN')).id;
  });
  afterAll(() => app.close());

  async function deliveredOrder(n: number, deliveredAt = new Date()) {
    const s = await signIn(app, phone(n));
    const h = bearer(s.accessToken);
    await api().put(`/v1/cart/items/${coordM}`).set(h).send({ quantity: 2 }).expect(200);
    const addr = await api().post('/v1/me/addresses').set(h).send(address).expect(201);
    const placed = (
      await api()
        .post('/v1/orders')
        .set(h)
        .set('Idempotency-Key', randomUUID())
        .set('X-Forwarded-For', freshIp(18))
        .send({ addressId: addr.body.id, paymentMethod: 'cod' })
        .expect(201)
    ).body as OrderView;
    await deliverOrder(app, warehouse, placed.id, deliveredAt);
    const order = (await api().get(`/v1/orders/${placed.id}`).set(h).expect(200)).body as OrderView;
    expect(order.status).toBe('delivered');
    return { h, order };
  }

  it('a delivered order can be returned in part, with a photo, until nothing is left', async () => {
    const { h, order } = await deliveredOrder(1);
    expect(order.canReturn).toBe(true);
    expect(order.returnableUntil).not.toBeNull();
    const item = order.items[0]!;

    const photo = (
      await api()
        .post(`/v1/orders/${order.id}/returns/photos`)
        .set(h)
        .set('Content-Type', 'image/png')
        .send(PNG)
        .expect(201)
    ).body as { key: string };
    expect(photo.key).toMatch(/^returns\/IN\/[0-9a-f-]{36}\/.+\.png$/);
    const stored = await app.get<DocumentStorage>(DOCUMENT_STORAGE).get(photo.key);
    expect(stored?.body.equals(PNG)).toBe(true);

    const first = (
      await api()
        .post(`/v1/orders/${order.id}/returns`)
        .set(h)
        .send({
          kind: 'return',
          reason: 'size_fit',
          note: 'Too tight across the shoulders',
          photos: [photo.key],
          items: [{ orderItemId: item.id, quantity: 1 }],
        })
        .expect(201)
    ).body as ReturnView;
    expect(first).toMatchObject({
      kind: 'return',
      status: 'requested',
      reason: 'size_fit',
      photoCount: 1,
      pickup: null,
      items: [{ orderItemId: item.id, quantity: 1, replacementVariantId: null }],
    });

    let view = (await api().get(`/v1/orders/${order.id}`).set(h).expect(200)).body as OrderView;
    expect(view.status).toBe('return_requested');
    expect(view.returns.map((r) => r.id)).toEqual([first.id]);
    expect(view.canReturn).toBe(true);

    await api()
      .post(`/v1/orders/${order.id}/returns`)
      .set(h)
      .send({
        kind: 'return',
        reason: 'changed_mind',
        items: [{ orderItemId: item.id, quantity: 2 }],
      })
      .expect(422)
      .expect((res) => expect(res.body).toMatchObject({ code: 'nothing_to_return', remaining: 1 }));
    await api()
      .post(`/v1/orders/${order.id}/returns`)
      .set(h)
      .send({
        kind: 'return',
        reason: 'changed_mind',
        items: [{ orderItemId: item.id, quantity: 1 }],
      })
      .expect(201);
    view = (await api().get(`/v1/orders/${order.id}`).set(h).expect(200)).body as OrderView;
    expect(view.returns).toHaveLength(2);
    expect(view.canReturn).toBe(false);
  });

  it('refuses a return once the market’s window has closed', async () => {
    const tenDaysAgo = new Date(Date.now() - 10 * 86_400_000);
    const { h, order } = await deliveredOrder(2, tenDaysAgo);
    expect(order.canReturn).toBe(false);
    await api()
      .post(`/v1/orders/${order.id}/returns`)
      .set(h)
      .send({
        kind: 'return',
        reason: 'size_fit',
        items: [{ orderItemId: order.items[0]!.id, quantity: 1 }],
      })
      .expect(422)
      .expect((res) => expect(res.body.code).toBe('return_window_closed'));
  });

  it('an exchange names a replacement size of the same product that is in stock', async () => {
    const { h, order } = await deliveredOrder(3);
    const item = order.items[0]!;
    const post = (body: object) => api().post(`/v1/orders/${order.id}/returns`).set(h).send(body);
    await post({
      kind: 'exchange',
      reason: 'size_fit',
      items: [{ orderItemId: item.id, quantity: 1 }],
    })
      .expect(422)
      .expect((res) => expect(res.body.code).toBe('replacement_required'));
    const kurta = await api().get('/v1/products/mustard-embroidered-cotton-kurta-set').expect(200);
    const otherProduct = (kurta.body.variants as { id: string }[])[0]!.id;
    await post({
      kind: 'exchange',
      reason: 'size_fit',
      items: [{ orderItemId: item.id, quantity: 1, replacementVariantId: otherProduct }],
    })
      .expect(422)
      .expect((res) => expect(res.body.code).toBe('replacement_invalid'));
    const ok = (
      await post({
        kind: 'exchange',
        reason: 'size_fit',
        items: [{ orderItemId: item.id, quantity: 1, replacementVariantId: coordL }],
      }).expect(201)
    ).body as ReturnView;
    expect(ok).toMatchObject({
      kind: 'exchange',
      items: [{ orderItemId: item.id, quantity: 1, replacementVariantId: coordL }],
    });
  });

  it('refuses orders that are not delivered, other people’s orders and foreign photo keys', async () => {
    const s = await signIn(app, phone(4));
    const h = bearer(s.accessToken);
    await api().put(`/v1/cart/items/${coordM}`).set(h).send({ quantity: 1 }).expect(200);
    const addr = await api().post('/v1/me/addresses').set(h).send(address).expect(201);
    const placed = (
      await api()
        .post('/v1/orders')
        .set(h)
        .set('Idempotency-Key', randomUUID())
        .set('X-Forwarded-For', freshIp(18))
        .send({ addressId: addr.body.id, paymentMethod: 'cod' })
        .expect(201)
    ).body as OrderView;
    expect(placed.canReturn).toBe(false);
    const body = {
      kind: 'return',
      reason: 'size_fit',
      items: [{ orderItemId: placed.items[0]!.id, quantity: 1 }],
    };
    await api().post(`/v1/orders/${placed.id}/returns`).set(h).send(body).expect(409);
    const other = bearer((await signIn(app, phone(5))).accessToken);
    await api().post(`/v1/orders/${placed.id}/returns`).set(other).send(body).expect(404);

    const { h: h2, order } = await deliveredOrder(6);
    await api()
      .post(`/v1/orders/${order.id}/returns`)
      .set(h2)
      .send({
        ...body,
        photos: ['returns/IN/someone-else/x.png'],
        items: [{ orderItemId: order.items[0]!.id, quantity: 1 }],
      })
      .expect(422)
      .expect((res) => expect(res.body.code).toBe('photo_invalid'));
    await api()
      .post(`/v1/orders/${order.id}/returns/photos`)
      .set(h2)
      .set('Content-Type', 'text/plain')
      .send('nope')
      .expect(400);
    // A file that says PNG but is not one is refused before it is stored.
    await api()
      .post(`/v1/orders/${order.id}/returns/photos`)
      .set(h2)
      .set('Content-Type', 'image/png')
      .send(Buffer.from('<svg onload=alert(1)></svg>'))
      .expect(422)
      .expect((res) => expect(res.body.code).toBe('photo_type'));
  });

  describe('support decides and the warehouse receives (T4.3b)', () => {
    const onHand = async (variantId: string) =>
      (
        await db
          .select()
          .from(stockLevels)
          .where(
            and(eq(stockLevels.variantId, variantId), eq(stockLevels.warehouseId, warehouseId)),
          )
      )[0]!.onHand;
    const requestReturn = async (h: Record<string, string>, order: OrderView, quantity = 1) =>
      (
        await api()
          .post(`/v1/orders/${order.id}/returns`)
          .set(h)
          .send({
            kind: 'return',
            reason: 'damaged',
            items: [{ orderItemId: order.items[0]!.id, quantity }],
          })
          .expect(201)
      ).body as ReturnView;

    it('approval books a reverse pickup, scans move it along, and good units go back on the shelf', async () => {
      const { h, order } = await deliveredOrder(10);
      const photo = (
        await api()
          .post(`/v1/orders/${order.id}/returns/photos`)
          .set(h)
          .set('Content-Type', 'image/png')
          .send(PNG)
          .expect(201)
      ).body as { key: string };
      const ret = (
        await api()
          .post(`/v1/orders/${order.id}/returns`)
          .set(h)
          .send({
            kind: 'return',
            reason: 'damaged',
            photos: [photo.key],
            items: [{ orderItemId: order.items[0]!.id, quantity: 1 }],
          })
          .expect(201)
      ).body as ReturnView;

      const queue = (await api().get('/v1/admin/returns?status=requested').set(support).expect(200))
        .body as { items: AdminReturnView[] };
      expect(queue.items.find((r) => r.id === ret.id)).toMatchObject({
        orderId: order.id,
        orderNumber: order.number,
        market: 'IN',
        photoCount: 1,
      });
      const shot = await api().get(`/v1/admin/returns/${ret.id}/photos/1`).set(support).expect(200);
      expect(shot.headers['content-type']).toMatch(/image\/png/);
      expect(Buffer.from(shot.body as Buffer).equals(PNG)).toBe(true);
      await api().get(`/v1/admin/returns/${ret.id}/photos/2`).set(support).expect(404);

      await api()
        .post(`/v1/admin/returns/${ret.id}/receive`)
        .set(warehouse)
        .send({
          items: [{ orderItemId: order.items[0]!.id, condition: 'good' }],
        })
        .expect(409);
      await api().post(`/v1/admin/returns/${ret.id}/approve`).set(warehouse).expect(403);
      const approved = (
        await api().post(`/v1/admin/returns/${ret.id}/approve`).set(support).expect(200)
      ).body as AdminReturnView;
      expect(approved.status).toBe('approved');
      expect(approved.pickup).toMatchObject({ kind: 'return', courier: 'fake', status: 'booked' });
      expect(approved.pickup!.awb).toMatch(/^FAKER/);
      const booking = app
        .get(FakeCourierProvider)
        .bookings.find((b) => b.direction === 'return' && b.orderId === order.id);
      expect(booking?.shipTo.postalCode).toBe(address.postalCode);
      await api().post(`/v1/admin/returns/${ret.id}/approve`).set(support).expect(409);

      await courierScan(app, approved.pickup!.awb, 'picked_up');
      let mine = (await api().get(`/v1/orders/${order.id}`).set(h).expect(200)).body as OrderView;
      expect(mine.returns[0]).toMatchObject({ id: ret.id, status: 'picked_up' });
      expect(mine.returns[0]!.pickup!.status).toBe('picked_up');

      const before = await onHand(coordM);
      const received = (
        await api()
          .post(`/v1/admin/returns/${ret.id}/receive`)
          .set(warehouse)
          .send({ items: [{ orderItemId: order.items[0]!.id, condition: 'good' }] })
          .expect(200)
      ).body as AdminReturnView;
      expect(received.status).toBe('received');
      expect(received.items[0]!.condition).toBe('good');
      expect(await onHand(coordM)).toBe(before + 1);
      const moves = await db
        .select()
        .from(stockMovements)
        .where(and(eq(stockMovements.refType, 'return'), eq(stockMovements.refId, ret.id)));
      expect(moves.map((m) => [m.type, m.qty])).toEqual([['receipt', 1]]);
      mine = (await api().get(`/v1/orders/${order.id}`).set(h).expect(200)).body as OrderView;
      expect(mine.status).toBe('return_requested');
      // Settlement: a credit note for the unit and a refund owed by bank transfer (cash order).
      const unitPrice = order.items[0]!.unitPrice;
      expect(mine.refunds).toEqual([
        expect.objectContaining({
          amount: unitPrice,
          currency: 'INR',
          method: 'bank',
          status: 'pending',
          returnId: ret.id,
        }),
      ]);
      const notes = (await api().get(`/v1/orders/${order.id}/credit-notes`).set(h).expect(200))
        .body as { items: InvoiceView[] };
      expect(notes.items).toHaveLength(1);
      expect(notes.items[0]).toMatchObject({ kind: 'credit_note' });
      expect(notes.items[0]!.number).toMatch(/^IN\/CN\/\d{2}-\d{2}\/\d{6}$/);
      expect(notes.items[0]!.totals).toMatchObject({
        subtotal: unitPrice,
        total: unitPrice,
        deliveryFee: 0,
      });
      const pdf = await api()
        .get(`/v1/orders/${order.id}/credit-notes/${notes.items[0]!.id}.pdf`)
        .set(h)
        .expect(200);
      expect(pdf.headers['content-type']).toMatch(/application\/pdf/);
      expect(pdf.body.subarray(0, 5).toString()).toBe('%PDF-');

      const audit = await db.select().from(auditLog).where(eq(auditLog.entityId, ret.id));
      expect(audit.map((a) => a.action)).toEqual(['return.approve', 'return.receive']);
    });

    it('a damaged unit is received and written off in the same ledger', async () => {
      const { h, order } = await deliveredOrder(11);
      const ret = await requestReturn(h, order, 2);
      await api().post(`/v1/admin/returns/${ret.id}/approve`).set(support).expect(200);
      const before = await onHand(coordM);
      await api()
        .post(`/v1/admin/returns/${ret.id}/receive`)
        .set(warehouse)
        .send({ items: [{ orderItemId: order.items[0]!.id, condition: 'damaged', note: 'torn' }] })
        .expect(200);
      expect(await onHand(coordM)).toBe(before);
      const moves = await db
        .select()
        .from(stockMovements)
        .where(and(eq(stockMovements.refType, 'return'), eq(stockMovements.refId, ret.id)));
      expect(moves.map((m) => [m.type, m.qty])).toEqual([['receipt', 2]]);
      const writeOff = await db
        .select()
        .from(stockMovements)
        .where(and(eq(stockMovements.variantId, coordM), eq(stockMovements.type, 'adjustment')));
      expect(writeOff.some((m) => m.qty === -2 && m.reason === 'damaged return: torn')).toBe(true);
      // Nothing good came back: no credit, no refund, and the order is closed.
      const mine = (await api().get(`/v1/orders/${order.id}`).set(h).expect(200)).body as OrderView;
      expect(mine.returns[0]!.status).toBe('rejected');
      expect(mine.refunds).toEqual([]);
      expect(mine.status).toBe('closed');
    });

    it('rejecting with a note closes the order when nothing else is open', async () => {
      const { h, order } = await deliveredOrder(12);
      const ret = await requestReturn(h, order);
      await api().post(`/v1/admin/returns/${ret.id}/reject`).set(support).send({}).expect(400);
      const rejected = (
        await api()
          .post(`/v1/admin/returns/${ret.id}/reject`)
          .set(support)
          .send({ note: 'Worn and washed' })
          .expect(200)
      ).body as AdminReturnView;
      expect(rejected).toMatchObject({ status: 'rejected', decisionNote: 'Worn and washed' });
      expect(rejected.resolvedAt).not.toBeNull();
      const mine = (await api().get(`/v1/orders/${order.id}`).set(h).expect(200)).body as OrderView;
      expect(mine.status).toBe('closed');
      expect(mine.canReturn).toBe(false);
      await api().post(`/v1/admin/returns/${ret.id}/approve`).set(support).expect(409);
      await api().get(`/v1/admin/returns/${randomUUID()}`).set(support).expect(404);
    });
  });

  describe('settlement (T4.3c)', () => {
    it('an exchange that comes back good becomes a zero-total replacement order', async () => {
      const { h, order } = await deliveredOrder(20);
      const item = order.items[0]!;
      const ret = (
        await api()
          .post(`/v1/orders/${order.id}/returns`)
          .set(h)
          .send({
            kind: 'exchange',
            reason: 'size_fit',
            items: [{ orderItemId: item.id, quantity: 1, replacementVariantId: coordL }],
          })
          .expect(201)
      ).body as ReturnView;
      await api().post(`/v1/admin/returns/${ret.id}/approve`).set(support).expect(200);
      const reservedBefore = (
        await db
          .select()
          .from(stockLevels)
          .where(and(eq(stockLevels.variantId, coordL), eq(stockLevels.warehouseId, warehouseId)))
      )[0]!.reserved;
      const received = (
        await api()
          .post(`/v1/admin/returns/${ret.id}/receive`)
          .set(warehouse)
          .send({ items: [{ orderItemId: item.id, condition: 'good' }] })
          .expect(200)
      ).body as AdminReturnView;
      expect(received.status).toBe('refunded');
      expect(received.exchangeOrderId).not.toBeNull();

      const replacement = (
        await api().get(`/v1/orders/${received.exchangeOrderId}`).set(h).expect(200)
      ).body as OrderView;
      expect(replacement).toMatchObject({
        status: 'placed',
        paymentMethod: order.paymentMethod,
        couponCode: 'EXCHANGE',
        totals: { total: 0, deliveryFee: 0, taxTotal: 0 },
      });
      expect(replacement.items).toEqual([
        expect.objectContaining({ variantId: coordL, quantity: 1, unitPrice: item.unitPrice }),
      ]);
      expect(replacement.address).toEqual(order.address);
      const reservedAfter = (
        await db
          .select()
          .from(stockLevels)
          .where(and(eq(stockLevels.variantId, coordL), eq(stockLevels.warehouseId, warehouseId)))
      )[0]!.reserved;
      expect(reservedAfter).toBe(reservedBefore + 1);
      const queue = (await api().get('/v1/admin/warehouse/queue').set(warehouse).expect(200))
        .body as { items: { id: string }[] };
      expect(queue.items.map((q) => q.id)).toContain(replacement.id);

      const original = (await api().get(`/v1/orders/${order.id}`).set(h).expect(200))
        .body as OrderView;
      expect(original.status).toBe('closed');
      expect(original.refunds).toEqual([]);
      const notes = (await api().get(`/v1/orders/${order.id}/credit-notes`).set(h).expect(200))
        .body as { items: InvoiceView[] };
      expect(notes.items).toHaveLength(1);
      expect(notes.items[0]!.totals.total).toBe(item.unitPrice);
    });

    it('the nightly job closes delivered orders once their window has ended', async () => {
      const tenDaysAgo = new Date(Date.now() - 10 * 86_400_000);
      const old = await deliveredOrder(21, tenDaysAgo);
      const fresh = await deliveredOrder(22);
      const closed = await app.get(OrderClosingService).closeExpired();
      expect(closed).toBeGreaterThanOrEqual(1);
      expect(
        (await api().get(`/v1/orders/${old.order.id}`).set(old.h).expect(200)).body.status,
      ).toBe('closed');
      expect(
        (await api().get(`/v1/orders/${fresh.order.id}`).set(fresh.h).expect(200)).body.status,
      ).toBe('delivered');
    });
  });
});
