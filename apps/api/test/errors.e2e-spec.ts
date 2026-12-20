import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestApp } from './app';

describe('errors and request ids (T1.7)', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(() => app.close());

  const api = () => request(app.getHttpServer());

  it('answers every error with one shape and a request id', async () => {
    const res = await api().get('/v1/products/does-not-exist').expect(404);
    expect(res.body).toEqual({
      statusCode: 404,
      error: 'Not Found',
      message: 'Product not found',
      requestId: expect.any(String),
    });
    expect(res.headers['x-request-id']).toBe(res.body.requestId);
  });

  it('keeps validation issues in the same shape', async () => {
    const res = await api().get('/v1/products?page=0').expect(400);
    expect(res.body).toMatchObject({
      statusCode: 400,
      error: 'Bad Request',
      message: 'Validation failed',
      issues: [{ path: ['page'] }],
      requestId: expect.any(String),
    });
  });

  it('echoes a caller-supplied request id', async () => {
    const res = await api().get('/v1/health').set('X-Request-Id', 'abc-123').expect(200);
    expect(res.headers['x-request-id']).toBe('abc-123');
  });

  it('hides internal details on an unexpected error', async () => {
    const res = await api().get('/v1/__crash').expect(500);
    expect(res.body).toEqual({
      statusCode: 500,
      error: 'Internal Server Error',
      message: 'Something went wrong',
      requestId: expect.any(String),
    });
    expect(JSON.stringify(res.body)).not.toContain('boom');
  });
});
