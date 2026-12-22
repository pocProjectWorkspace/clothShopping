import type { INestApplication } from '@nestjs/common';
import type { OrderView, ReturnView } from '@kapda/catalog';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DOCUMENT_STORAGE } from '../src/documents/document-storage';
import type { DocumentStorage } from '../src/documents/document-storage';
import { createTestApp } from './app';
import { bearer, deliverOrder, freshIp, signIn, staffSession } from './helpers';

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
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    const res = await api().get('/v1/products/lavender-linen-co-ord-set').expect(200);
    const variants = res.body.variants as { id: string; size: string }[];
    coordM = variants.find((v) => v.size === 'M')!.id;
    coordL = variants.find((v) => v.size === 'L')!.id;
    warehouse = await staffSession(app, phone(90), 'warehouse');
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
  });
});
