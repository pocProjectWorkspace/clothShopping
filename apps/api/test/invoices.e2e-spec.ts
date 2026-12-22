import type { INestApplication } from '@nestjs/common';
import type { InvoiceView, OrderView, PaymentIntentView } from '@kapda/catalog';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { signFakeWebhook } from '../src/payments/fake-payment.provider';
import { createTestApp } from './app';
import { bearer, freshIp, signIn } from './helpers';

const phone = (n: number) => `+9199070${String(n).padStart(5, '0')}`;
const address = {
  name: 'Asha',
  phone: '+919990700001',
  line1: '12 MG Road',
  city: 'Bengaluru',
  region: 'Karnataka',
  postalCode: '560001',
};

describe('tax invoices (T3.8)', () => {
  let app: INestApplication;
  let kurtaM: string;
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    const res = await api().get('/v1/products/mustard-embroidered-cotton-kurta-set').expect(200);
    kurtaM = (res.body.variants as { id: string; size: string }[]).find((v) => v.size === 'M')!.id;
  });
  afterAll(() => app.close());

  async function orderFor(n: number, paymentMethod: 'online' | 'cod') {
    const s = await signIn(app, phone(n));
    const h = bearer(s.accessToken);
    await api().put(`/v1/cart/items/${kurtaM}`).set(h).send({ quantity: 2 }).expect(200);
    await api().put('/v1/cart/coupon').set(h).send({ code: 'SAVE50' }).expect(200);
    const addr = await api().post('/v1/me/addresses').set(h).send(address).expect(201);
    const order = (
      await api()
        .post('/v1/orders')
        .set(h)
        .set('Idempotency-Key', randomUUID())
        .set('X-Forwarded-For', freshIp(15))
        .send({ addressId: addr.body.id, paymentMethod })
        .expect(201)
    ).body as OrderView;
    return { h, order };
  }

  const seq = (number: string) => Number(number.split('/')[2]);

  it('issues a numbered invoice for a COD order and serves its PDF to the owner only', async () => {
    const a = await orderFor(1, 'cod');
    const invoice = (await api().get(`/v1/orders/${a.order.id}/invoice`).set(a.h).expect(200))
      .body as InvoiceView;
    expect(invoice.number).toMatch(/^IN\/\d{2}-\d{2}\/\d{6}$/);
    expect(invoice.kind).toBe('invoice');
    expect(invoice.totals).toEqual({
      currency: 'INR',
      subtotal: a.order.totals.totalMrp - a.order.totals.productDiscount,
      couponDiscount: a.order.totals.couponDiscount,
      deliveryFee: a.order.totals.deliveryFee,
      taxTotal: a.order.totals.taxTotal,
      total: a.order.totals.total,
    });
    expect(invoice.pdfPath).toBe(`/v1/orders/${a.order.id}/invoice.pdf`);

    const pdf = await api().get(invoice.pdfPath).set(a.h).expect(200);
    expect(pdf.headers['content-type']).toMatch(/application\/pdf/);
    expect(pdf.body.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.body.length).toBeGreaterThan(1000);
    expect(pdf.headers['content-disposition']).toContain(invoice.number.replaceAll('/', '-'));

    // The same order asked again gives the same invoice, not a second number.
    const again = (await api().get(`/v1/orders/${a.order.id}/invoice`).set(a.h).expect(200))
      .body as InvoiceView;
    expect(again.id).toBe(invoice.id);

    const b = await orderFor(2, 'cod');
    const next = (await api().get(`/v1/orders/${b.order.id}/invoice`).set(b.h).expect(200))
      .body as InvoiceView;
    expect(seq(next.number)).toBeGreaterThan(seq(invoice.number));
    await api().get(`/v1/orders/${a.order.id}/invoice`).set(b.h).expect(404);
    await api().get(`/v1/orders/${a.order.id}/invoice.pdf`).set(b.h).expect(404);
  });

  it('an online order has no invoice until its payment is captured', async () => {
    const { h, order } = await orderFor(3, 'online');
    await api().get(`/v1/orders/${order.id}/invoice`).set(h).expect(409);
    const intent = (await api().post(`/v1/orders/${order.id}/pay`).set(h).expect(201))
      .body as PaymentIntentView;
    const raw = JSON.stringify({
      id: `evt_${randomUUID()}`,
      type: 'payment.captured',
      payment: {
        id: `pay_${randomUUID()}`,
        orderId: intent.providerOrderId,
        amount: intent.amount,
        currency: intent.currency,
        method: 'card',
      },
    });
    await api()
      .post('/v1/webhooks/fake')
      .set('Content-Type', 'application/json')
      .set('X-Fake-Signature', signFakeWebhook(raw))
      .send(raw)
      .expect(200);
    const invoice = (await api().get(`/v1/orders/${order.id}/invoice`).set(h).expect(200))
      .body as InvoiceView;
    expect(invoice.totals.total).toBe(order.totals.total);
  });
});
