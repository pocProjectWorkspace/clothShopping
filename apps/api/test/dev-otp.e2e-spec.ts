import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { FakeSmsProvider } from '../src/sms/fake-sms.provider';
import { createTestApp } from './app';
import { freshIp } from './helpers';

describe('GET /v1/dev/otp (fake SMS only, T2.9b)', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(() => app.close());

  const api = () => request(app.getHttpServer());

  it('returns the last code sent to a phone, accepting the local format', async () => {
    const phone = '+919940100901';
    await api().post('/v1/auth/otp').set('X-Forwarded-For', freshIp(9)).send({ phone }).expect(200);
    const sent = [...app.get(FakeSmsProvider).sent].reverse().find((m) => m.to === phone)!;
    const code = sent.body.match(/\b(\d{6})\b/)![1];
    const res = await api().get('/v1/dev/otp?phone=9940100901').expect(200);
    expect(res.body).toEqual({ phone, code });
  });

  it('is 404 for a phone that was never sent a code, and 400 without a phone', async () => {
    await api().get('/v1/dev/otp?phone=9940100999').expect(404);
    await api().get('/v1/dev/otp').expect(400);
  });

  it('does not exist when SMS_MODE is live', async () => {
    const live = await createTestApp({
      config: (base) => ({
        ...base,
        sms: {
          mode: 'live',
          msg91: { authKey: 'x', templateId: 'x', senderId: 'KAPDA' },
          uae: { url: 'https://sms.example.test', apiKey: 'x', senderId: 'KAPDA' },
        },
      }),
    });
    try {
      await request(live.getHttpServer()).get('/v1/dev/otp?phone=9940100901').expect(404);
    } finally {
      await live.close();
    }
  });
});
