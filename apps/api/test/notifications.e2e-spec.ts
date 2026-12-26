import type { INestApplication } from '@nestjs/common';
import type { OrderView } from '@kapda/catalog';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DRIZZLE } from '../src/db/db.module';
import type { Db } from '../src/db/db.module';
import { notifications, users } from '../src/db/schema';
import type { NotificationRow } from '../src/db/schema';
import {
  FakeEmailProvider,
  FakePushProvider,
  FakeWhatsAppProvider,
} from '../src/notifications/channels';
import { FakeSmsProvider } from '../src/sms/fake-sms.provider';
import { createTestApp } from './app';
import { bearer, courierScan, freshIp, signIn, staffSession } from './helpers';

const phone = (n: number) => `+9199140${String(n).padStart(5, '0')}`;
const address = {
  name: 'Asha',
  phone: '+919991400001',
  line1: '12 MG Road',
  city: 'Bengaluru',
  region: 'Karnataka',
  postalCode: '560001',
};

async function until<T>(
  probe: () => Promise<T | undefined> | T | undefined,
  ms = 8000,
): Promise<T> {
  const deadline = Date.now() + ms;
  for (;;) {
    const value = await probe();
    if (value !== undefined) return value;
    if (Date.now() > deadline) throw new Error('timed out waiting');
    await new Promise((r) => setTimeout(r, 100));
  }
}

describe('order notifications (T4.5)', () => {
  let app: INestApplication;
  let db: Db;
  let variantId: string;
  let warehouse: Record<string, string>;
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DRIZZLE);
    const res = await api().get('/v1/products/teal-banarasi-silk-blend-saree').expect(200);
    const variants = res.body.variants as { id: string; size: string }[];
    variantId = (variants.find((v) => v.size === 'L') ?? variants[1] ?? variants[0])!.id;
    warehouse = await staffSession(app, phone(90), 'warehouse');
  });
  afterAll(() => app.close());

  async function placeCod(n: number, beforePlacing?: () => void) {
    const s = await signIn(app, phone(n));
    const h = bearer(s.accessToken);
    beforePlacing?.();
    await api().put(`/v1/cart/items/${variantId}`).set(h).send({ quantity: 1 }).expect(200);
    const addr = await api().post('/v1/me/addresses').set(h).send(address).expect(201);
    const placed = (
      await api()
        .post('/v1/orders')
        .set(h)
        .set('Idempotency-Key', randomUUID())
        .set('X-Forwarded-For', freshIp(20))
        .send({ addressId: addr.body.id, paymentMethod: 'cod' })
        .expect(201)
    ).body as OrderView;
    return { h, userId: s.user.id, order: placed };
  }
  const rowsFor = (orderId: string) =>
    db.select().from(notifications).where(eq(notifications.orderId, orderId));
  const sentRows = async (orderId: string, template: string) =>
    (await rowsFor(orderId)).filter((r) => r.template === template && r.status !== 'queued');

  it('tells the shopper on every channel they can be reached on when an order is placed', async () => {
    const { userId, order } = await placeCod(1);
    const rows = await until(async () => {
      const r = await sentRows(order.id, 'notify.placed');
      return r.length >= 3 ? r : undefined;
    });
    expect(rows.map((r) => r.channel).sort()).toEqual(['push', 'sms', 'whatsapp']);
    expect(rows.every((r) => r.status === 'sent')).toBe(true);
    // The stored payload carries no destination, only what the template needs.
    expect(Object.keys(rows[0]!.payload).sort()).toEqual([
      'amount',
      'currency',
      'link',
      'orderNumber',
    ]);
    const sms = app
      .get(FakeSmsProvider)
      .sent.find((m) => m.to === phone(1) && m.body.includes(order.number));
    expect(sms?.body).toContain(`/orders/${order.id}`);
    expect(sms?.body).toContain('confirmed');
    expect(app.get(FakeWhatsAppProvider).sent.some((m) => m.to === phone(1))).toBe(true);
    expect(app.get(FakePushProvider).sent.find((m) => m.userId === userId)).toMatchObject({
      title: `Order ${order.number} confirmed`,
      data: { orderId: order.id },
    });
    // No email on file, so nothing about this order goes out by email. (Other emails, such as
    // the stock-alert digest to the warehouse, may be sent by the same app in a parallel run.)
    expect(
      app.get(FakeEmailProvider).sent.filter((m) => m.text.includes(order.number)),
    ).toHaveLength(0);
  });

  it('emails too once the shopper has an email, and follows the parcel through packed, shipped and delivered', async () => {
    const { userId, order } = await placeCod(2);
    await db.update(users).set({ email: 'asha@example.com' }).where(eq(users.id, userId));
    const packed = await api().post(`/v1/admin/orders/${order.id}/pack`).set(warehouse).expect(201);
    const awb = packed.body.awb as string;
    await until(async () =>
      (await sentRows(order.id, 'notify.packed')).length >= 4 ? true : undefined,
    );
    const email = app.get(FakeEmailProvider).sent.find((m) => m.to === 'asha@example.com');
    expect(email).toMatchObject({ subject: `Order ${order.number} is packed`, market: 'IN' });

    await courierScan(app, awb, 'picked_up');
    const shipped = await until(async () => {
      const m = app
        .get(FakeSmsProvider)
        .sent.find((x) => x.to === phone(2) && x.body.includes('on its way'));
      return m ?? undefined;
    });
    expect(shipped.body).toContain(awb);

    await courierScan(app, awb, 'delivered');
    const delivered = await until(async () => {
      const m = app
        .get(FakeSmsProvider)
        .sent.find((x) => x.to === phone(2) && x.body.includes('delivered'));
      return m ?? undefined;
    });
    expect(delivered.body).toMatch(/Returns are open for \d+ days/);
    const all = await rowsFor(order.id);
    expect(new Set(all.map((r) => r.template))).toEqual(
      new Set(['notify.placed', 'notify.packed', 'notify.shipped', 'notify.delivered']),
    );
  });

  it('retries a failed send with backoff and records the attempt', async () => {
    const sms = app.get(FakeSmsProvider);
    const { order } = await placeCod(3, () => {
      sms.failNext = 1;
    });
    const retried = await until(async () => {
      const rows = await rowsFor(order.id);
      const row = rows.find((r) => r.channel === 'sms');
      return row && row.status === 'sent' && row.attempts === 2 ? row : undefined;
    }, 15000);
    expect(retried.lastError).toContain('fake SMS gateway is down');
    expect(sms.sent.some((m) => m.to === phone(3) && m.body.includes(order.number))).toBe(true);
  });

  it('says nothing about a cancellation twice and tells the shopper once', async () => {
    const { h, order } = await placeCod(4);
    await api().post(`/v1/orders/${order.id}/cancel`).set(h).send({}).expect(200);
    const rows: NotificationRow[] = await until(async () => {
      const r = await sentRows(order.id, 'notify.cancelled');
      return r.length >= 3 ? r : undefined;
    });
    expect(rows.filter((r) => r.channel === 'sms')).toHaveLength(1);
    const msg = app
      .get(FakeSmsProvider)
      .sent.find((m) => m.to === phone(4) && m.body.includes('cancelled'));
    expect(msg?.body).toContain(order.number);
  });
});
