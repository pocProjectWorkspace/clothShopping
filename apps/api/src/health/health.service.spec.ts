import { describe, expect, it } from 'vitest';

import { HealthService } from './health.service';

const okDb = { execute: async () => ({ rows: [{ '?column?': 1 }] }) };
const badDb = {
  execute: async () => {
    throw new Error('connection refused');
  },
};
const okRedis = { ping: async () => 'PONG' };
const okSearch = { ping: async () => ({ body: true }) };
const badSearch = {
  ping: async () => {
    throw new Error('ECONNREFUSED');
  },
};
const badRedis = {
  ping: async () => {
    throw new Error('ECONNREFUSED');
  },
};

describe('HealthService', () => {
  it('reports ok when the database and Redis both answer', async () => {
    const service = new HealthService(okDb as never, okRedis as never, okSearch as never);
    expect(await service.check()).toEqual({
      status: 'ok',
      checks: { db: 'ok', redis: 'ok', search: 'ok' },
    });
  });

  it('is degraded, not failed, when only search is down', async () => {
    const service = new HealthService(okDb as never, okRedis as never, badSearch as never);
    expect(await service.check()).toEqual({
      status: 'degraded',
      checks: { db: 'ok', redis: 'ok', search: 'fail' },
    });
  });

  it('reports which dependency failed without leaking the error text', async () => {
    const service = new HealthService(okDb as never, badRedis as never, okSearch as never);
    expect(await service.check()).toEqual({
      status: 'fail',
      checks: { db: 'ok', redis: 'fail', search: 'ok' },
    });
    const service2 = new HealthService(badDb as never, okRedis as never, okSearch as never);
    expect(await service2.check()).toEqual({
      status: 'fail',
      checks: { db: 'fail', redis: 'ok', search: 'ok' },
    });
  });

  it('does not hang on a dependency that never answers', async () => {
    const hanging = { ping: () => new Promise<string>(() => undefined) };
    const service = new HealthService(okDb as never, hanging as never, okSearch as never, 50);
    expect(await service.check()).toEqual({
      status: 'fail',
      checks: { db: 'ok', redis: 'fail', search: 'ok' },
    });
  });
});
