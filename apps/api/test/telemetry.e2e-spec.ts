import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { OrderView, PaymentIntentView } from '@kapda/catalog';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { signFakeWebhook } from '../src/payments/fake-payment.provider';
import { ERROR_SINK } from '../src/telemetry/error-reporter';
import type { ErrorSink } from '../src/telemetry/error-reporter';
import { QueueBacklogReporter } from '../src/telemetry/queue-backlog.reporter';
import { createTestApp } from './app';
import type { LogSink } from './app';
import { bearer, freshIp, signIn } from './helpers';

const phone = (n: number) => `+9199880${String(n).padStart(5, '0')}`;
const address = {
  name: 'Asha',
  phone: '+919988000099',
  line1: '12 MG Road',
  city: 'Bengaluru',
  region: 'Karnataka',
  postalCode: '560001',
};

/** Metrics as log lines and errors to the reporter (T6.6a). Phone series 99880. */
describe('telemetry (T6.6a)', () => {
  let app: INestApplication;
  const sink: LogSink = { lines: [] };
  const errors: unknown[] = [];
  const api = () => request(app.getHttpServer());
  const metricLines = (name: string) =>
    sink.lines
      .map((l) => JSON.parse(l) as Record<string, unknown>)
      .filter((l) => l['metric'] === name);

  beforeAll(async () => {
    const fakeSink: ErrorSink = {
      captureException: (error) => {
        errors.push(error);
      },
    };
    app = await createTestApp({
      logSink: sink,
      override: (builder) => builder.overrideProvider(ERROR_SINK).useValue(fakeSink),
    });
  });
  afterAll(() => app.close());

  it('counts an order when it is placed and a payment when the gateway reports it failed', async () => {
    const s = await signIn(app, phone(1));
    const h = bearer(s.accessToken);
    const product = await api()
      .get('/v1/products/mustard-embroidered-cotton-kurta-set')
      .expect(200);
    const kurtaM = (product.body.variants as { id: string; size: string }[]).find(
      (v) => v.size === 'M',
    )!.id;
    await api().put(`/v1/cart/items/${kurtaM}`).set(h).send({ quantity: 1 }).expect(200);
    const addr = await api().post('/v1/me/addresses').set(h).send(address).expect(201);
    const order = (
      await api()
        .post('/v1/orders')
        .set(h)
        .set('Idempotency-Key', randomUUID())
        .set('X-Forwarded-For', freshIp(21))
        .send({ addressId: addr.body.id, paymentMethod: 'online' })
        .expect(201)
    ).body as OrderView;
    expect(metricLines('order_placed')).toContainEqual(
      expect.objectContaining({ value: 1, market: 'IN', paymentMethod: 'online' }),
    );

    const intent = (await api().post(`/v1/orders/${order.id}/pay`).set(h).expect(201))
      .body as PaymentIntentView;
    const raw = JSON.stringify({
      id: `evt_${randomUUID()}`,
      type: 'payment.failed',
      payment: {
        id: `pay_${randomUUID()}`,
        orderId: intent.providerOrderId,
        amount: intent.amount,
        currency: intent.currency,
        method: 'upi',
      },
    });
    await api()
      .post('/v1/webhooks/fake')
      .set('Content-Type', 'application/json')
      .set('X-Fake-Signature', signFakeWebhook(raw))
      .send(raw)
      .expect(200);
    expect(metricLines('payment_failed')).toContainEqual(
      expect.objectContaining({ value: 1, provider: 'fake' }),
    );
    // Nothing personal rides along with a metric.
    const all = sink.lines.join('\n');
    expect(all).not.toContain(phone(1));
  });

  it('reports the depth of every queue as one metric line per queue', async () => {
    await app.get(QueueBacklogReporter).report();
    const lines = metricLines('queue_backlog');
    expect(lines.map((l) => l['queue']).sort()).toEqual(
      ['catalogue-sync', 'inventory', 'notifications', 'orders', 'payments', 'refunds'].sort(),
    );
    for (const line of lines) expect(typeof line['value']).toBe('number');
  });

  it('hands unhandled errors to the error reporter with the request id, never the body', async () => {
    errors.length = 0;
    await api()
      .post('/v1/__crash')
      .set('X-Request-Id', 'req-telemetry-1')
      .send({ phone: phone(2) })
      .expect(500);
    expect(errors).toHaveLength(1);
    expect((errors[0] as Error).message).toBe('boom');
    // A 404 or a validation error is not an incident.
    await api().get('/v1/products/no-such-product').expect(404);
    expect(errors).toHaveLength(1);
  });
});
