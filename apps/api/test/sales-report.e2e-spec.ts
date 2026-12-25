import type { INestApplication } from '@nestjs/common';
import type { OrderView, SalesReportView } from '@kapda/catalog';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestApp } from './app';
import { bearer, freshIp, signIn, staffSession } from './helpers';

const today = () => new Date().toISOString().slice(0, 10);
const address = {
  name: 'Asha',
  phone: '+919979500009',
  line1: '12 MG Road',
  city: 'Bengaluru',
  region: 'Karnataka',
  postalCode: '560001',
};

/** Phone series 99795. Places one cash order on the seeded chinos and cancels it at the end. */
describe('sales report (T5.6c, ADM-3)', () => {
  let app: INestApplication;
  let finance: Record<string, string>;
  let warehouse: Record<string, string>;
  let shopper: Record<string, string>;
  let order: OrderView;
  let productId: string;
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    finance = await staffSession(app, '+919979500001', 'finance');
    warehouse = await staffSession(app, '+919979500002', 'warehouse');
    shopper = bearer((await signIn(app, '+919979500003')).accessToken);
    const product = (await api().get('/v1/products/charcoal-stretch-chinos').expect(200)).body as {
      id: string;
      variants: { id: string; inStock: boolean }[];
    };
    productId = product.id;
    const variant = product.variants.find((v) => v.inStock) ?? product.variants[0]!;
    await api().put(`/v1/cart/items/${variant.id}`).set(shopper).send({ quantity: 2 }).expect(200);
    const addr = await api().post('/v1/me/addresses').set(shopper).send(address).expect(201);
    order = (
      await api()
        .post('/v1/orders')
        .set(shopper)
        .set('Idempotency-Key', randomUUID())
        .set('X-Forwarded-For', freshIp(23))
        .send({ addressId: addr.body.id, paymentMethod: 'cod' })
        .expect(201)
    ).body as OrderView;
    expect(order.status).toBe('placed');
  });

  afterAll(async () => {
    // Gives the units back so other suites see the seeded stock.
    await api()
      .post(`/v1/orders/${order.id}/cancel`)
      .set(shopper)
      .send({})
      .catch(() => undefined);
    await app.close();
  });

  it('is for finance and admins only, and checks its dates', async () => {
    await api().get('/v1/admin/reports/sales').set(shopper).expect(403);
    await api().get('/v1/admin/reports/sales').set(warehouse).expect(403);
    await api().get('/v1/admin/reports/sales').set(finance).query({ from: 'now' }).expect(400);
    await api()
      .get('/v1/admin/reports/sales')
      .set(finance)
      .query({ from: '2027-02-02', to: '2027-02-01' })
      .expect(400);
  });

  it('counts the day’s orders, units and revenue, by status, payment method and product', async () => {
    const res = await api()
      .get('/v1/admin/reports/sales')
      .set(finance)
      .query({ from: today(), to: today() })
      .expect(200);
    const report = res.body as SalesReportView;
    expect(report).toMatchObject({ market: 'IN', currency: 'INR', from: today(), to: today() });
    expect(report.totals.orders).toBeGreaterThanOrEqual(1);
    expect(report.totals.units).toBeGreaterThanOrEqual(2);
    expect(report.totals.revenue).toBeGreaterThanOrEqual(order.totals.total);
    expect(report.totals.tax).toBeGreaterThanOrEqual(order.totals.taxTotal);
    expect(report.byStatus.placed!.orders).toBeGreaterThanOrEqual(1);
    expect(report.byPaymentMethod.cod.orders).toBeGreaterThanOrEqual(1);
    expect(report.byPaymentMethod.cod.revenue).toBeGreaterThanOrEqual(order.totals.total);
    expect(report.byDay.find((d) => d.day === today())).toMatchObject({
      orders: expect.any(Number),
    });
    const top = report.topProducts.find((p) => p.productId === productId);
    expect(top).toBeDefined();
    expect(top!.units).toBeGreaterThanOrEqual(2);
    expect(top!.revenue).toBeGreaterThan(0);
    expect(report.returns).toMatchObject({
      requested: expect.any(Number),
      refunded: expect.any(Number),
    });
    expect(report.refunds).toMatchObject({ count: expect.any(Number), amount: expect.any(Number) });
  });

  it('downloads the same figures by day as CSV', async () => {
    const res = await api()
      .get('/v1/admin/reports/sales.csv')
      .set(finance)
      .query({ from: today(), to: today() })
      .expect(200);
    expect(res.headers['content-type']).toMatch(/^text\/csv/);
    expect(res.headers['content-disposition']).toMatch(/sales-.*\.csv/);
    const lines = res.text.trim().split(/\r?\n/);
    expect(lines[0]).toBe(
      'day,orders,units,revenue,discounts,delivery,tax,cancelled_orders,cancelled_amount',
    );
    expect(lines.some((l) => l.startsWith(today()))).toBe(true);
    await api().get('/v1/admin/reports/sales.csv').set(warehouse).expect(403);
  });
});
