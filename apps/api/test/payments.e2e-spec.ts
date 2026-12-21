import type { INestApplication } from '@nestjs/common';
import type { OrderView, PaymentIntentView } from '@kapda/catalog';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DRIZZLE } from '../src/db/db.module';
import type { Db } from '../src/db/db.module';
import { orderEvents, payments, stockReservations, webhookEvents } from '../src/db/schema';
import { signFakeWebhook } from '../src/payments/fake-payment.provider';
import { createTestApp } from './app';
import { bearer, freshIp, signIn } from './helpers';

const phone = (n: number) => `+9199050${String(n).padStart(5, '0')}`;
const address = {
  name: 'Asha',
  phone: '+919990500001',
  line1: '12 MG Road',
  city: 'Bengaluru',
  region: 'Karnataka',
  postalCode: '560001',
};

describe('payments: POST /orders/:id/pay and POST /webhooks/:provider (T3.6a)', () => {
  let app: INestApplication;
  let db: Db;
  let kurtaM: string;
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DRIZZLE);
    const res = await api().get('/v1/products/mustard-embroidered-cotton-kurta-set').expect(200);
    kurtaM = (res.body.variants as { id: string; size: string }[]).find((v) => v.size === 'M')!.id;
  });
  afterAll(() => app.close());

  async function orderFor(n: number, paymentMethod: 'online' | 'cod') {
    const s = await signIn(app, phone(n));
    const h = bearer(s.accessToken);
    await api().put(`/v1/cart/items/${kurtaM}`).set(h).send({ quantity: 1 }).expect(200);
    const addr = await api().post('/v1/me/addresses').set(h).send(address).expect(201);
    const order = (
      await api()
        .post('/v1/orders')
        .set(h)
        .set('Idempotency-Key', randomUUID())
        .set('X-Forwarded-For', freshIp(13))
        .send({ addressId: addr.body.id, paymentMethod })
        .expect(201)
    ).body as OrderView;
    return { h, order };
  }

  const webhook = (body: object, signature?: string) => {
    const raw = JSON.stringify(body);
    return api()
      .post('/v1/webhooks/fake')
      .set('Content-Type', 'application/json')
      .set('X-Fake-Signature', signature ?? signFakeWebhook(raw))
      .send(raw);
  };

  const captured = (intent: PaymentIntentView, over: Partial<Record<string, unknown>> = {}) => ({
    id: `evt_${randomUUID()}`,
    type: 'payment.captured',
    payment: {
      id: `pay_${randomUUID()}`,
      orderId: intent.providerOrderId,
      amount: intent.amount,
      currency: intent.currency,
      method: 'upi',
      ...over,
    },
  });

  const status = async (h: Record<string, string>, id: string) =>
    ((await api().get(`/v1/orders/${id}`).set(h).expect(200)).body as OrderView).status;

  it('starts a payment once per order and refuses orders that are not awaiting payment', async () => {
    const { h, order } = await orderFor(1, 'online');
    const first = (await api().post(`/v1/orders/${order.id}/pay`).set(h).expect(201))
      .body as PaymentIntentView;
    expect(first).toMatchObject({
      provider: 'fake',
      amount: order.totals.total,
      currency: order.currency,
      providerOrderId: expect.stringMatching(/^fake_/),
    });
    const again = (await api().post(`/v1/orders/${order.id}/pay`).set(h).expect(201))
      .body as PaymentIntentView;
    expect(again.providerOrderId).toBe(first.providerOrderId);
    expect(await db.select().from(payments).where(eq(payments.orderId, order.id))).toHaveLength(1);

    const cod = await orderFor(2, 'cod');
    await api().post(`/v1/orders/${cod.order.id}/pay`).set(cod.h).expect(409);
    await api().post(`/v1/orders/${order.id}/pay`).set(cod.h).expect(404);
  });

  it("prices the gateway order in the order's own currency, whatever market the request names", async () => {
    const { h, order } = await orderFor(7, 'online');
    // An INR order asked for from the UAE market must not become an AED (fils) payment.
    await api().post(`/v1/orders/${order.id}/pay`).set(h).set('X-Market', 'AE').expect(404);
    const intent = (await api().post(`/v1/orders/${order.id}/pay`).set(h).expect(201))
      .body as PaymentIntentView;
    expect(intent.currency).toBe('INR');
    expect(await db.select().from(payments).where(eq(payments.orderId, order.id))).toHaveLength(1);
  });

  it('a verified capture places the order and keeps its stock; a replay is ignored', async () => {
    const { h, order } = await orderFor(3, 'online');
    const intent = (await api().post(`/v1/orders/${order.id}/pay`).set(h).expect(201))
      .body as PaymentIntentView;
    const event = captured(intent);
    const first = await webhook(event).expect(200);
    expect(first.body).toMatchObject({ received: true, duplicate: false });
    expect(await status(h, order.id)).toBe('placed');
    const [payment] = await db.select().from(payments).where(eq(payments.orderId, order.id));
    expect(payment).toMatchObject({
      status: 'captured',
      providerPaymentId: event.payment.id,
      method: 'upi',
    });
    const [hold] = await db
      .select()
      .from(stockReservations)
      .where(eq(stockReservations.orderId, order.id));
    expect(hold).toMatchObject({ status: 'held', expiresAt: null });

    const replay = await webhook(event).expect(200);
    expect(replay.body).toMatchObject({ received: true, duplicate: true });
    const events = await db.select().from(orderEvents).where(eq(orderEvents.orderId, order.id));
    expect(events.filter((e) => e.toStatus === 'placed')).toHaveLength(1);
    const stored = await db.select().from(webhookEvents).where(eq(webhookEvents.eventId, event.id));
    expect(stored).toHaveLength(1);
    expect(stored[0]!.processedAt).not.toBeNull();
  });

  it('refuses a bad signature and stores nothing', async () => {
    const { h, order } = await orderFor(4, 'online');
    const intent = (await api().post(`/v1/orders/${order.id}/pay`).set(h).expect(201))
      .body as PaymentIntentView;
    const event = captured(intent);
    await webhook(event, 'deadbeef').expect(401);
    expect(await status(h, order.id)).toBe('pending_payment');
    expect(
      await db.select().from(webhookEvents).where(eq(webhookEvents.eventId, event.id)),
    ).toEqual([]);
  });

  it('a failed payment keeps the order waiting with its stock, and a later capture still places it', async () => {
    const { h, order } = await orderFor(5, 'online');
    const intent = (await api().post(`/v1/orders/${order.id}/pay`).set(h).expect(201))
      .body as PaymentIntentView;
    await webhook({ ...captured(intent), type: 'payment.failed' }).expect(200);
    expect(await status(h, order.id)).toBe('pending_payment');
    const [payment] = await db.select().from(payments).where(eq(payments.orderId, order.id));
    expect(payment!.status).toBe('failed');
    const [hold] = await db
      .select()
      .from(stockReservations)
      .where(eq(stockReservations.orderId, order.id));
    expect(hold!.status).toBe('held');

    await webhook(captured(intent)).expect(200);
    expect(await status(h, order.id)).toBe('placed');
  });

  it('ignores a capture whose amount or currency does not match the order', async () => {
    const { h, order } = await orderFor(6, 'online');
    const intent = (await api().post(`/v1/orders/${order.id}/pay`).set(h).expect(201))
      .body as PaymentIntentView;
    const short = await webhook(captured(intent, { amount: intent.amount - 100 })).expect(200);
    expect(short.body).toMatchObject({ received: true, applied: false });
    expect(await status(h, order.id)).toBe('pending_payment');
    await webhook(captured(intent, { currency: 'USD' })).expect(200);
    expect(await status(h, order.id)).toBe('pending_payment');
  });

  it('answers 404 for a provider that is not configured, and 200 for events it does not act on', async () => {
    await api()
      .post('/v1/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .send('{}')
      .expect(404);
    const unknown = await webhook({
      id: `evt_${randomUUID()}`,
      type: 'refund.created',
      payment: { id: 'x', orderId: 'fake_missing', amount: 1, currency: 'INR' },
    }).expect(200);
    expect(unknown.body).toMatchObject({ received: true, applied: false });
  });
});
