import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestApp } from './app';
import type { LogSink } from './app';

/** Nothing listens on this port, so every OpenSearch call fails at once. */
const DEAD_OPENSEARCH = 'http://127.0.0.1:9';

describe('catalogue with OpenSearch down (T2.8a)', () => {
  let app: INestApplication;
  const logSink: LogSink = { lines: [] };
  beforeAll(async () => {
    app = await createTestApp({
      logSink,
      config: (base) => ({ ...base, opensearchUrl: DEAD_OPENSEARCH }),
    });
  });
  afterAll(() => app.close());

  it('still starts and serves products and categories', async () => {
    const res = await request(app.getHttpServer()).get('/v1/products?pageSize=100').expect(200);
    expect(res.body.total).toBe(24);
    await request(app.getHttpServer()).get('/v1/categories').expect(200);
    expect(logSink.lines.join('\n')).toMatch(/OpenSearch unavailable at start-up/);
  });

  it('reports degraded health with HTTP 200, so the instance stays in rotation', async () => {
    const res = await request(app.getHttpServer()).get('/v1/health').expect(200);
    expect(res.body).toEqual({
      status: 'degraded',
      checks: { db: 'ok', redis: 'ok', search: 'fail' },
    });
  });
});
