import type { INestApplication } from '@nestjs/common';
import { Logger } from 'nestjs-pino';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestApp } from './app';
import type { LogSink } from './app';

const PHONE = '+919876543210';
const TOKEN = 'secret-bearer-token-value';

describe('structured logs with PII redaction (T1.7)', () => {
  let app: INestApplication;
  let sink: LogSink;
  beforeAll(async () => {
    sink = { lines: [] };
    app = await createTestApp({ logSink: sink });
  });
  afterAll(() => app.close());

  it('writes one JSON line per request with the request id and never the Authorization header', async () => {
    sink.lines.length = 0;
    await request(app.getHttpServer())
      .get('/v1/health')
      .set('Authorization', `Bearer ${TOKEN}`)
      .set('X-Request-Id', 'req-log-1')
      .expect(200);
    const all = sink.lines.join('\n');
    expect(all).not.toContain(TOKEN);
    const line = sink.lines.map((l) => JSON.parse(l)).find((l) => l.req?.id === 'req-log-1');
    expect(line).toMatchObject({
      req: { method: 'GET', url: '/v1/health' },
      res: { statusCode: 200 },
    });
    expect(line.req.headers.authorization).toBe('[Redacted]');
  });

  it('redacts a phone number in a request body that is logged', async () => {
    sink.lines.length = 0;
    const logger = app.get(Logger);
    logger.log({ body: { phone: PHONE, address: { line1: '12 MG Road' } }, msg: 'otp requested' });
    logger.warn({ customer: { email: 'a@b.com', phone: PHONE } }, 'lookup');
    const all = sink.lines.join('\n');
    expect(all).toContain('otp requested');
    expect(all).not.toContain(PHONE);
    expect(all).not.toContain('MG Road');
    expect(all).not.toContain('a@b.com');
  });

  it('redacts a phone number in a request body when a request fails', async () => {
    sink.lines.length = 0;
    await request(app.getHttpServer())
      .post('/v1/__crash')
      .send({ items: [{ variantId: 'prod-01-v1', quantity: 1 }], phone: PHONE })
      .expect(500);
    const all = sink.lines.join('\n');
    expect(all).toContain('boom'); // the error itself is logged for the on-call engineer
    expect(all).not.toContain(PHONE);
  });
});
