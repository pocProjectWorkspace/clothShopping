import type { INestApplication } from '@nestjs/common';
import type { CartView, OrderView } from '@kapda/catalog';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DRIZZLE } from '../src/db/db.module';
import type { Db } from '../src/db/db.module';
import { markets } from '@kapda/catalog';

import { couponRedemptions, payments, stockReservations } from '../src/db/schema';
import { InventoryService } from '../src/inventory/inventory.service';
import { createTestApp } from './app';
import { bearer, freshIp, signIn } from './helpers';

const phone = (n: number) => `+9199000${String(n).padStart(5, '0')}`;
const address = {
  name: 'Asha',
  phone: '+919990000001',
  line1: '12 MG Road',
  city: 'Bengaluru',
  region: 'Karnataka',
  postalCode: '560001',
};

describe('POST /orders (T3.5)', () => {
  let app: INestApplication;
  let db: Db;
  let inventory: InventoryService;
  let kurtaM: string;
  let kurtaL: string;
  let saree: string;
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DRIZZLE);
    inventory = app.get(InventoryService);
    const res = await api().get('/v1/products/mustard-embroidered-cotton-kurta-set').expect(200);
    const variants = res.body.variants as { id: string; size: string }[];
    kurtaM = variants.find((v) => v.size === 'M')!.id;
    kurtaL = variants.find((v) => v.size === 'L')!.id;
    const pricey = await api().get('/v1/products/teal-banarasi-silk-blend-saree').expect(200);
    saree = (pricey.body.variants as { id: string }[])[0]!.id;
  });
  afterAll(() => app.close());

  async function shopper(
    n: number,
    items: { variantId: string; quantity: number }[],
    postal = '560001',
  ) {
    const s = await signIn(app, phone(n));
    const h = bearer(s.accessToken);
    for (const item of items) {
      await api()
        .put(`/v1/cart/items/${item.variantId}`)
        .set(h)
        .send({ quantity: item.quantity })
        .expect(200);
    }
    const addr = await api()
      .post('/v1/me/addresses')
      .set(h)
      .send({ ...address, postalCode: postal })
      .expect(201);
    return { h, userId: s.user.id, addressId: addr.body.id as string };
  }

  const place = (h: Record<string, string>, body: object, key = randomUUID()) =>
    api()
      .post('/v1/orders')
      .set(h)
      .set('Idempotency-Key', key)
      .set('X-Forwarded-For', freshIp(12))
      .send(body);

  it('places a COD order from the account cart: priced on the server, snapshots taken, cart emptied', async () => {
    const { h, addressId } = await shopper(1, [{ variantId: kurtaM, quantity: 2 }]);
    const cart = (await api().get('/v1/cart').set(h).expect(200)).body as CartView;
    const res = await place(h, { addressId, paymentMethod: 'cod' }).expect(201);
    const order = res.body as OrderView;
    expect(order.number).toMatch(/^IN-\d{7}$/);
    expect(order.status).toBe('placed');
    expect(order.paymentMethod).toBe('cod');
    expect(order.totals.total).toBe(cart.totals.total);
    expect(order.totals.taxTotal).toBeGreaterThan(0);
    expect(order.items).toHaveLength(1);
    expect(order.items[0]).toMatchObject({
      variantId: kurtaM,
      quantity: 2,
      title: cart.lines[0]!.title,
      unitPrice: cart.lines[0]!.unitPrice,
    });
    expect(order.address).toMatchObject({ name: 'Asha', postalCode: '560001' });
    expect(order.placedAt).not.toBeNull();
    expect(order.expectedDelivery).toMatchObject({
      from: expect.any(String),
      to: expect.any(String),
    });

    const after = (await api().get('/v1/cart').set(h).expect(200)).body as CartView;
    expect(after.lines).toEqual([]);
    const held = await db
      .select()
      .from(stockReservations)
      .where(eq(stockReservations.orderId, order.id));
    expect(held).toEqual([
      expect.objectContaining({ variantId: kurtaM, qty: 2, status: 'held', expiresAt: null }),
    ]);

    const listed = (await api().get('/v1/orders').set(h).expect(200)).body as {
      items: OrderView[];
    };
    expect(listed.items.map((o) => o.id)).toEqual([order.id]);
    expect((await api().get(`/v1/orders/${order.id}`).set(h).expect(200)).body.id).toBe(order.id);
  });

  it('an online order waits for payment with a 30-minute reservation, and records the coupon', async () => {
    const { h, addressId, userId } = await shopper(2, [{ variantId: kurtaM, quantity: 2 }]);
    await api().put('/v1/cart/coupon').set(h).send({ code: 'SAVE50' }).expect(200);
    const order = (await place(h, { addressId, paymentMethod: 'online' }).expect(201))
      .body as OrderView;
    expect(order.status).toBe('pending_payment');
    expect(order.placedAt).toBeNull();
    expect(order.couponCode).toBe('SAVE50');
    expect(order.totals.couponDiscount).toBe(5000);
    const [held] = await db
      .select()
      .from(stockReservations)
      .where(eq(stockReservations.orderId, order.id));
    const minutes = (held!.expiresAt!.getTime() - Date.now()) / 60000;
    expect(minutes).toBeGreaterThan(28);
    expect(minutes).toBeLessThanOrEqual(30);
    const redemptions = await db
      .select()
      .from(couponRedemptions)
      .where(eq(couponRedemptions.orderId, order.id));
    expect(redemptions).toEqual([expect.objectContaining({ userId })]);
  });

  it('is idempotent on the Idempotency-Key and refuses an empty cart or a foreign address', async () => {
    const { h, addressId } = await shopper(3, [{ variantId: kurtaM, quantity: 1 }]);
    const key = randomUUID();
    const first = (await place(h, { addressId, paymentMethod: 'cod' }, key).expect(201))
      .body as OrderView;
    const again = (await place(h, { addressId, paymentMethod: 'cod' }, key).expect(200))
      .body as OrderView;
    expect(again.id).toBe(first.id);
    // The cart is empty now: a new key gets a clean 422.
    const empty = await place(h, { addressId, paymentMethod: 'cod' }).expect(422);
    expect(empty.body.code).toBe('empty_cart');
    await api().post('/v1/orders').set(h).send({ addressId, paymentMethod: 'cod' }).expect(400);
    const other = await shopper(4, [{ variantId: kurtaM, quantity: 1 }]);
    await place(other.h, { addressId, paymentMethod: 'cod' }).expect(404);
  });

  it('refuses an address the courier does not serve, and COD where COD is off', async () => {
    const none = await shopper(5, [{ variantId: kurtaM, quantity: 1 }], '110000');
    const res = await place(none.h, { addressId: none.addressId, paymentMethod: 'cod' }).expect(
      422,
    );
    expect(res.body.code).toBe('not_serviceable');
    const noCod = await shopper(6, [{ variantId: kurtaM, quantity: 1 }], '560009');
    const cod = await place(noCod.h, { addressId: noCod.addressId, paymentMethod: 'cod' }).expect(
      422,
    );
    expect(cod.body.code).toBe('cod_unavailable');
    await place(noCod.h, { addressId: noCod.addressId, paymentMethod: 'online' }).expect(201);
  });

  it('COD is refused above the market cap and where the market excludes it; a COD order has a cod payment row', async () => {
    const big = await shopper(7, [{ variantId: saree, quantity: 10 }]);
    const cart = (await api().get('/v1/cart').set(big.h).expect(200)).body as CartView;
    expect(cart.totals.total).toBeGreaterThan(markets.IN.codMaxOrderValue!);
    const over = await place(big.h, { addressId: big.addressId, paymentMethod: 'cod' }).expect(422);
    expect(over.body).toMatchObject({
      code: 'cod_limit',
      maxOrderValue: markets.IN.codMaxOrderValue,
    });
    await place(big.h, { addressId: big.addressId, paymentMethod: 'online' }).expect(201);

    const islands = await shopper(8, [{ variantId: kurtaM, quantity: 1 }], '744101');
    const svc = await api().get('/v1/serviceability?postal=744101').expect(200);
    expect(svc.body).toMatchObject({
      serviceable: true,
      codAvailable: false,
      codMaxOrderValue: markets.IN.codMaxOrderValue,
    });
    const excluded = await place(islands.h, {
      addressId: islands.addressId,
      paymentMethod: 'cod',
    }).expect(422);
    expect(excluded.body.code).toBe('cod_unavailable');

    const cod = await shopper(9, [{ variantId: kurtaM, quantity: 1 }]);
    const order = (
      await place(cod.h, { addressId: cod.addressId, paymentMethod: 'cod' }).expect(201)
    ).body as OrderView;
    const rows = await db.select().from(payments).where(eq(payments.orderId, order.id));
    expect(rows).toEqual([
      expect.objectContaining({ provider: 'cod', status: 'created', amount: order.totals.total }),
    ]);
  });

  it('gives the last unit to exactly one of 20 parallel orders; the rest fail as just sold out (STK-4)', async () => {
    const warehouseId = (await inventory.warehouseFor('IN')).id;
    const shoppers = await Promise.all(
      Array.from({ length: 20 }, (_, i) => shopper(10 + i, [{ variantId: kurtaL, quantity: 1 }])),
    );
    const available = (await inventory.available([kurtaL], warehouseId)).get(kurtaL)!;
    await db.transaction((tx) =>
      inventory.adjust(tx, {
        warehouseId,
        variantId: kurtaL,
        delta: 1 - available,
        reason: 'count',
        actorId: null,
      }),
    );
    const results = await Promise.all(
      shoppers.map((s) => place(s.h, { addressId: s.addressId, paymentMethod: 'cod' })),
    );
    const created = results.filter((r) => r.status === 201);
    const soldOut = results.filter((r) => r.status === 422);
    expect(created).toHaveLength(1);
    expect(soldOut).toHaveLength(19);
    expect(soldOut[0]!.body).toMatchObject({ code: 'sold_out', variantIds: [kurtaL] });
    expect((await inventory.available([kurtaL], warehouseId)).get(kurtaL)).toBe(0);
    // The losers keep their bag so they can pick another size.
    const loser = shoppers.find((_, i) => results[i]!.status === 422)!;
    const cart = (await api().get('/v1/cart').set(loser.h).expect(200)).body as CartView;
    expect(cart.lines).toHaveLength(1);
  });
});
