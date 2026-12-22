import type { INestApplication } from '@nestjs/common';
import type { AdminRefundView, OrderView, RefundReportView, ReturnView } from '@kapda/catalog';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DRIZZLE } from '../src/db/db.module';
import type { Db } from '../src/db/db.module';
import { auditLog, refunds } from '../src/db/schema';
import { FakePaymentProvider, signFakeWebhook } from '../src/payments/fake-payment.provider';
import { RefundsService } from '../src/refunds/refunds.service';
import { createTestApp } from './app';
import { bearer, courierScan, deliverOrder, freshIp, signIn, staffSession } from './helpers';

const phone = (n: number) => `+9199130${String(n).padStart(5, '0')}`;
const address = {
  name: 'Asha',
  phone: '+919991300001',
  line1: '12 MG Road',
  city: 'Bengaluru',
  region: 'Karnataka',
  postalCode: '560001',
};

describe('refunds (T4.4)', () => {
  let app: INestApplication;
  let db: Db;
  let sareeM: string;
  let warehouse: Record<string, string>;
  let support: Record<string, string>;
  let finance: Record<string, string>;
  let financeId: string;
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DRIZZLE);
    const res = await api().get('/v1/products/teal-banarasi-silk-blend-saree').expect(200);
    const variants = res.body.variants as { id: string; size: string }[];
    sareeM = (variants.find((v) => v.size === 'M') ?? variants[0])!.id;
    warehouse = await staffSession(app, phone(90), 'warehouse');
    support = await staffSession(app, phone(91), 'support');
    finance = await staffSession(app, phone(92), 'finance');
    financeId = (await api().get('/v1/me').set(finance).expect(200)).body.id as string;
  });
  afterAll(() => app.close());

  async function order(n: number, paymentMethod: 'online' | 'cod') {
    const s = await signIn(app, phone(n));
    const h = bearer(s.accessToken);
    await api().put(`/v1/cart/items/${sareeM}`).set(h).send({ quantity: 1 }).expect(200);
    const addr = await api().post('/v1/me/addresses').set(h).send(address).expect(201);
    let placed = (
      await api()
        .post('/v1/orders')
        .set(h)
        .set('Idempotency-Key', randomUUID())
        .set('X-Forwarded-For', freshIp(19))
        .send({ addressId: addr.body.id, paymentMethod })
        .expect(201)
    ).body as OrderView;
    if (paymentMethod === 'online') {
      const intent = (await api().post(`/v1/orders/${placed.id}/pay`).set(h).expect(201)).body as {
        providerOrderId: string;
      };
      await api().post(`/v1/dev/payments/${intent.providerOrderId}/capture`).expect(200);
      placed = (await api().get(`/v1/orders/${placed.id}`).set(h).expect(200)).body as OrderView;
      expect(placed.status).toBe('placed');
    }
    return { h, order: placed };
  }
  const view = async (h: Record<string, string>, id: string) =>
    (await api().get(`/v1/orders/${id}`).set(h).expect(200)).body as OrderView;
  const webhook = (body: object) => {
    const raw = JSON.stringify(body);
    return api()
      .post('/v1/webhooks/fake')
      .set('Content-Type', 'application/json')
      .set('X-Fake-Signature', signFakeWebhook(raw))
      .send(raw);
  };

  it('a prepaid cancellation is refunded through the gateway and completes on its webhook', async () => {
    const { h, order: o } = await order(1, 'online');
    await api().post(`/v1/orders/${o.id}/cancel`).set(h).send({}).expect(200);
    let mine = await view(h, o.id);
    expect(mine.refunds[0]).toMatchObject({
      amount: o.totals.total,
      method: 'original',
      needsPayoutDetails: false,
    });
    const refundId = mine.refunds[0]!.id;

    // The queue worker may already be on it; whoever claims the row first asks the gateway.
    expect(await app.get(RefundsService).process(refundId)).toBe('processing');
    const fake = app.get(FakePaymentProvider);
    for (let i = 0; i < 20 && !fake.refunds.some((r) => r.reference === refundId); i++) {
      await new Promise((r) => setTimeout(r, 100));
    }
    const sent = fake.refunds.find((r) => r.reference === refundId);
    expect(sent).toMatchObject({ amount: o.totals.total, currency: 'INR' });
    mine = await view(h, o.id);
    expect(mine.refunds[0]!.status).toBe('processing');
    // A second run is a no-op: the gateway is only asked once.
    expect(await app.get(RefundsService).process(refundId)).toBe('processing');
    expect(
      app.get(FakePaymentProvider).refunds.filter((r) => r.reference === refundId),
    ).toHaveLength(1);

    const event = {
      id: `evt_${randomUUID()}`,
      type: 'refund.processed',
      refund: {
        id: sent!.providerRefundId,
        paymentId: sent!.providerPaymentId,
        amount: o.totals.total,
        currency: 'INR',
      },
    };
    expect((await webhook(event).expect(200)).body).toMatchObject({ applied: true });
    expect((await webhook(event).expect(200)).body).toMatchObject({ duplicate: true });
    mine = await view(h, o.id);
    expect(mine.refunds[0]).toMatchObject({ status: 'refunded' });
    expect(mine.refunds[0]!.completedAt).not.toBeNull();
    // Wrong amount: refused and left alone.
    const bad = { ...event, id: `evt_${randomUUID()}`, refund: { ...event.refund, amount: 1 } };
    expect((await webhook(bad).expect(200)).body).toMatchObject({ applied: false });
  });

  it('a cash-order return is refunded by bank transfer once the shopper gives details and finance pays', async () => {
    const { h, order: o } = await order(2, 'cod');
    await deliverOrder(app, warehouse, o.id);
    const ret = (
      await api()
        .post(`/v1/orders/${o.id}/returns`)
        .set(h)
        .send({
          kind: 'return',
          reason: 'changed_mind',
          items: [{ orderItemId: o.items[0]!.id, quantity: 1 }],
        })
        .expect(201)
    ).body as ReturnView;
    await api().post(`/v1/admin/returns/${ret.id}/approve`).set(support).expect(200);
    await api()
      .post(`/v1/admin/returns/${ret.id}/receive`)
      .set(warehouse)
      .send({ items: [{ orderItemId: o.items[0]!.id, condition: 'good' }] })
      .expect(200);
    let mine = await view(h, o.id);
    const refund = mine.refunds[0]!;
    expect(refund).toMatchObject({
      method: 'bank',
      status: 'pending',
      needsPayoutDetails: true,
      returnId: ret.id,
    });

    await api()
      .post(`/v1/admin/refunds/${refund.id}/complete`)
      .set(finance)
      .send({ reference: 'UTR123' })
      .expect(409);
    await api()
      .post(`/v1/orders/${o.id}/refunds/${refund.id}/payout`)
      .set(h)
      .send({ kind: 'bank', accountName: 'Asha', accountNumber: 'xx' })
      .expect(400);
    const updated = (
      await api()
        .post(`/v1/orders/${o.id}/refunds/${refund.id}/payout`)
        .set(h)
        .send({
          kind: 'bank',
          accountName: 'Asha K',
          accountNumber: '001234567890',
          bankCode: 'HDFC0000123',
        })
        .expect(200)
    ).body as OrderView['refunds'][number];
    expect(updated.needsPayoutDetails).toBe(false);

    const queue = (await api().get('/v1/admin/refunds?status=pending').set(finance).expect(200))
      .body as {
      items: AdminRefundView[];
    };
    const listed = queue.items.find((r) => r.id === refund.id)!;
    const asSupport = (await api().get('/v1/admin/refunds?status=pending').set(support).expect(200))
      .body as { items: AdminRefundView[] };
    expect(asSupport.items.find((r) => r.id === refund.id)!.payoutDetails).toEqual({
      kind: 'bank',
      accountName: 'Asha K',
      accountNumber: '••••7890',
      bankCode: null,
    });
    expect(listed).toMatchObject({
      orderNumber: o.number,
      payoutDetails: { kind: 'bank', accountNumber: '001234567890' },
    });
    await api()
      .post(`/v1/admin/refunds/${refund.id}/complete`)
      .set(support)
      .send({ reference: 'UTR123' })
      .expect(403);
    const done = (
      await api()
        .post(`/v1/admin/refunds/${refund.id}/complete`)
        .set(finance)
        .send({ reference: 'UTR123' })
        .expect(200)
    ).body as AdminRefundView;
    expect(done).toMatchObject({ status: 'refunded', payoutReference: 'UTR123' });
    mine = await view(h, o.id);
    expect(mine.status).toBe('closed');
    expect(mine.returns[0]!.status).toBe('refunded');
    const audit = await db.select().from(auditLog).where(eq(auditLog.entityId, refund.id));
    expect(audit).toEqual([
      expect.objectContaining({ actorId: financeId, action: 'refund.complete' }),
    ]);
    await api()
      .post(`/v1/admin/refunds/${refund.id}/complete`)
      .set(finance)
      .send({ reference: 'again' })
      .expect(409);
  });

  it('a parcel returned to origin refunds a prepaid order without being asked', async () => {
    const { h, order: o } = await order(3, 'online');
    const packed = await api().post(`/v1/admin/orders/${o.id}/pack`).set(warehouse).expect(201);
    await courierScan(app, packed.body.awb as string, 'picked_up');
    await courierScan(app, packed.body.awb as string, 'rto');
    const mine = await view(h, o.id);
    expect(mine.status).toBe('rto');
    expect(mine.refunds).toEqual([
      expect.objectContaining({ amount: o.totals.total, method: 'original' }),
    ]);
    const rows = await db.select().from(refunds).where(eq(refunds.orderId, o.id));
    expect(rows[0]!.reason).toBe('rto');
    // A cash RTO owes nothing.
    const cash = await order(4, 'cod');
    const packedCash = await api()
      .post(`/v1/admin/orders/${cash.order.id}/pack`)
      .set(warehouse)
      .expect(201);
    await courierScan(app, packedCash.body.awb as string, 'picked_up');
    await courierScan(app, packedCash.body.awb as string, 'rto');
    expect((await view(cash.h, cash.order.id)).refunds).toEqual([]);
  });

  it('finance reconciles refunds over a date range', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const report = (
      await api()
        .get(`/v1/admin/reports/refunds?from=${today}&to=${today}`)
        .set(finance)
        .expect(200)
    ).body as RefundReportView;
    expect(report).toMatchObject({ market: 'IN', currency: 'INR', from: today, to: today });
    expect(report.totals.refunded.count).toBeGreaterThanOrEqual(2);
    expect(
      report.byMethod.original.count + report.byMethod.bank.count + report.byMethod.wallet.count,
    ).toBe(report.items.length);
    await api().get('/v1/admin/reports/refunds?from=2026-13-01').set(finance).expect(400);
    await api().get('/v1/admin/reports/refunds').set(support).expect(403);
  });
});
