import type { INestApplication } from '@nestjs/common';
import type { OrderView } from '@kapda/catalog';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DRIZZLE } from '../src/db/db.module';
import type { Db } from '../src/db/db.module';
import { orderEvents, stockReservations } from '../src/db/schema';
import { PENDING_PAYMENT_MINUTES } from '../src/checkout/checkout.service';
import { PAYMENTS_QUEUE } from '../src/jobs/queue.module';
import type { PaymentsQueue } from '../src/jobs/queue.module';
import { PaymentTimeoutService, expireJobId } from '../src/payments/payment-timeout.service';
import { createTestApp } from './app';
import type { LogSink } from './app';
import { bearer, freshIp, signIn } from './helpers';

const phone = (n: number) => `+9199060${String(n).padStart(5, '0')}`;
const address = {
  name: 'Asha',
  phone: '+919990600001',
  line1: '12 MG Road',
  city: 'Bengaluru',
  region: 'Karnataka',
  postalCode: '560001',
};

describe('payment timeout job (T3.6b)', () => {
  let app: INestApplication;
  let db: Db;
  let queue: PaymentsQueue;
  let timeouts: PaymentTimeoutService;
  let kurtaM: string;
  const logSink: LogSink = { lines: [] };
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp({ logSink });
    db = app.get(DRIZZLE);
    queue = app.get(PAYMENTS_QUEUE);
    timeouts = app.get(PaymentTimeoutService);
    const res = await api().get('/v1/products/mustard-embroidered-cotton-kurta-set').expect(200);
    kurtaM = (res.body.variants as { id: string; size: string }[]).find((v) => v.size === 'M')!.id;
  });
  afterAll(async () => {
    for (const line of logSink.lines) if (line.includes('"level":"error"')) console.error(line);
    await app.close();
  });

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
        .set('X-Forwarded-For', freshIp(14))
        .send({ addressId: addr.body.id, paymentMethod })
        .expect(201)
    ).body as OrderView;
    return { h, order };
  }

  const status = async (h: Record<string, string>, id: string) =>
    ((await api().get(`/v1/orders/${id}`).set(h).expect(200)).body as OrderView).status;

  it('queues an expiry job 30 minutes out when an online order is created, and none for COD', async () => {
    const { order } = await orderFor(1, 'online');
    const job = await queue.getJob(expireJobId(order.id));
    expect(job).toBeDefined();
    expect(job!.data).toEqual({ orderId: order.id });
    expect(job!.opts.delay).toBe(PENDING_PAYMENT_MINUTES * 60_000);

    const cod = await orderFor(2, 'cod');
    expect(await queue.getJob(expireJobId(cod.order.id))).toBeUndefined();
  });

  it('cancels an order still awaiting payment and releases its stock', async () => {
    const { h, order } = await orderFor(3, 'online');
    const outcome = await timeouts.expire(order.id);
    expect(outcome).toBe('cancelled');
    expect(await status(h, order.id)).toBe('cancelled');
    const holds = await db
      .select()
      .from(stockReservations)
      .where(eq(stockReservations.orderId, order.id));
    expect(holds.map((r) => r.status)).toEqual(['released']);
    const events = await db.select().from(orderEvents).where(eq(orderEvents.orderId, order.id));
    expect(events.at(-1)).toMatchObject({
      toStatus: 'cancelled',
      actorId: null,
      reason: 'payment timeout',
    });
    await api().post(`/v1/orders/${order.id}/pay`).set(h).expect(409);
  });

  it('is a no-op for an order that was paid (or placed) in time', async () => {
    const { h, order } = await orderFor(4, 'cod');
    expect(await timeouts.expire(order.id)).toBe('skipped');
    expect(await status(h, order.id)).toBe('placed');
    const holds = await db
      .select()
      .from(stockReservations)
      .where(eq(stockReservations.orderId, order.id));
    expect(holds.map((r) => r.status)).toEqual(['held']);
    expect(await timeouts.expire(randomUUID())).toBe('skipped');
  });

  it('the worker runs the job: an order queued with no delay is cancelled shortly after', async () => {
    const { h, order } = await orderFor(5, 'online');
    await queue.add('expire', { orderId: order.id }, { jobId: `expire-now-${order.id}` });
    const deadline = Date.now() + 15_000;
    let current = await status(h, order.id);
    while (current !== 'cancelled' && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 250));
      current = await status(h, order.id);
    }
    expect(current).toBe('cancelled');
  });
});
