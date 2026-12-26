import type { INestApplication } from '@nestjs/common';
import type { OrderView, PickListView, ShipmentView } from '@kapda/catalog';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestApp } from './app';
import { bearer, freshIp, signIn, staffSession } from './helpers';

const barcode = '8901234990810';
const address = {
  name: 'Asha',
  phone: '+919981000009',
  line1: '12 MG Road',
  city: 'Bengaluru',
  region: 'Karnataka',
  postalCode: '560001',
};

/**
 * Phone series 99810. Owns the seeded oxford shirt (no other suite touches it): gives one
 * variant a barcode and a bin, orders two units and packs them, so two stay reserved.
 */
describe('pick list, scan-to-pack and documents (T5.7a, FUL-1)', () => {
  let app: INestApplication;
  let warehouse: Record<string, string>;
  let support: Record<string, string>;
  let shopper: Record<string, string>;
  let variantId: string;
  let sku: string;
  let order: OrderView;
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    const catalogue = await staffSession(app, '+919981000001', 'catalogue');
    warehouse = await staffSession(app, '+919981000002', 'warehouse');
    support = await staffSession(app, '+919981000003', 'support');
    shopper = bearer((await signIn(app, '+919981000004')).accessToken);
    const product = (await api().get('/v1/products/navy-slim-fit-oxford-shirt').expect(200))
      .body as { id: string; variants: { id: string; sku: string; inStock: boolean }[] };
    const variant = product.variants.find((v) => v.inStock)!;
    variantId = variant.id;
    sku = variant.sku;
    await api()
      .patch(`/v1/admin/products/${product.id}/variants/${variantId}`)
      .set(catalogue)
      .send({ barcode })
      .expect(200);
    await api()
      .put(`/v1/admin/inventory/levels/${variantId}`)
      .set(warehouse)
      .send({ binLocation: 'B-07' })
      .expect(200);

    await api().put(`/v1/cart/items/${variantId}`).set(shopper).send({ quantity: 2 }).expect(200);
    const addr = await api().post('/v1/me/addresses').set(shopper).send(address).expect(201);
    order = (
      await api()
        .post('/v1/orders')
        .set(shopper)
        .set('Idempotency-Key', randomUUID())
        .set('X-Forwarded-For', freshIp(24))
        .send({ addressId: addr.body.id, paymentMethod: 'cod' })
        .expect(201)
    ).body as OrderView;
    expect(order.status).toBe('placed');
  });

  afterAll(() => app.close());

  it('lists the order’s lines by bin for the warehouse, and for nobody else', async () => {
    await api().get(`/v1/admin/orders/${order.id}/pick-list`).set(support).expect(403);
    await api().get(`/v1/admin/orders/${order.id}/pick-list`).set(shopper).expect(403);
    await api()
      .get(`/v1/admin/orders/${order.id}/pick-list`)
      .set(warehouse)
      .set('X-Market', 'AE')
      .expect(404);
    const res = await api()
      .get(`/v1/admin/orders/${order.id}/pick-list`)
      .set(warehouse)
      .expect(200);
    const list = res.body as PickListView;
    expect(list).toMatchObject({ orderId: order.id, number: order.number, status: 'placed' });
    expect(list.lines).toHaveLength(1);
    expect(list.lines[0]).toMatchObject({ sku, barcode, quantity: 2, bin: 'B-07' });
    expect(list.lines[0]!.title).toContain('oxford');
  });

  it('refuses to pack when the scanned codes do not match the lines, naming the difference', async () => {
    const short = await api()
      .post(`/v1/admin/orders/${order.id}/pack`)
      .set(warehouse)
      .send({ scanned: [barcode] })
      .expect(409);
    expect(short.body).toMatchObject({
      reason: 'scan_mismatch',
      missing: [{ sku, quantity: 1 }],
      unexpected: [],
    });
    const wrong = await api()
      .post(`/v1/admin/orders/${order.id}/pack`)
      .set(warehouse)
      .send({ scanned: [barcode, barcode, 'NOT-A-CODE'] })
      .expect(409);
    expect(wrong.body).toMatchObject({
      reason: 'scan_mismatch',
      missing: [],
      unexpected: ['NOT-A-CODE'],
    });
    expect(
      ((await api().get(`/v1/orders/${order.id}`).set(shopper).expect(200)).body as OrderView)
        .status,
    ).toBe('placed');
  });

  it('packs once every unit is scanned (by barcode or SKU) and then serves the label and the invoice', async () => {
    const packed = (
      await api()
        .post(`/v1/admin/orders/${order.id}/pack`)
        .set(warehouse)
        .send({ scanned: [barcode, sku] })
        .expect(201)
    ).body as ShipmentView;
    expect(packed.status).toBe('booked');
    const label = await api()
      .get(`/v1/admin/orders/${order.id}/label.pdf`)
      .set(warehouse)
      .expect(200);
    expect(label.headers['content-type']).toBe('application/pdf');
    const invoice = await api()
      .get(`/v1/admin/orders/${order.id}/invoice.pdf`)
      .set(warehouse)
      .expect(200);
    expect(invoice.headers['content-type']).toBe('application/pdf');
    expect(invoice.headers['content-disposition']).toMatch(/inline; filename=".+\.pdf"/);
    await api().get(`/v1/admin/orders/${order.id}/invoice.pdf`).set(support).expect(403);
    await api()
      .get(`/v1/admin/orders/${order.id}/invoice.pdf`)
      .set(warehouse)
      .set('X-Market', 'AE')
      .expect(404);
    const list = (
      await api().get(`/v1/admin/orders/${order.id}/pick-list`).set(warehouse).expect(200)
    ).body as PickListView;
    expect(list.status).toBe('packed');
  });
});
