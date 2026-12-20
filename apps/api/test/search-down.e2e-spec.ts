import { Writable } from 'node:stream';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app';
import { APP_CONFIG, loadConfig } from '../src/config/config';
import { LOG_STREAM } from '../src/logging/logging.module';

/** Nothing listens on this port, so every OpenSearch call fails at once. */
const DEAD_OPENSEARCH = 'http://127.0.0.1:9';

describe('catalogue with OpenSearch down (T2.8a)', () => {
  let app: INestApplication;
  const lines: string[] = [];
  beforeAll(async () => {
    const config = { ...loadConfig(process.env), opensearchUrl: DEAD_OPENSEARCH };
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(APP_CONFIG)
      .useValue(config)
      .overrideProvider(LOG_STREAM)
      .useValue(
        new Writable({
          write(chunk, _enc, cb) {
            lines.push(String(chunk));
            cb();
          },
        }),
      )
      .compile();
    app = configureApp(moduleRef.createNestApplication({ bufferLogs: true }));
    await app.init();
  });
  afterAll(() => app.close());

  it('still starts and serves products and categories', async () => {
    const res = await request(app.getHttpServer()).get('/v1/products?pageSize=100').expect(200);
    expect(res.body.total).toBe(24);
    await request(app.getHttpServer()).get('/v1/categories').expect(200);
    expect(lines.join('\n')).toMatch(/OpenSearch unavailable at start-up/);
  });

  it('reports degraded health with HTTP 200, so the instance stays in rotation', async () => {
    const res = await request(app.getHttpServer()).get('/v1/health').expect(200);
    expect(res.body).toEqual({
      status: 'degraded',
      checks: { db: 'ok', redis: 'ok', search: 'fail' },
    });
  });
});
