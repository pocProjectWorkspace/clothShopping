import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { FakeSmsProvider } from '../src/sms/fake-sms.provider';
import { createTestApp } from './app';
import { freshIp } from './helpers';

const phone = (n: number) => `+9199930${String(n).padStart(5, '0')}`;

/** Mobile sessions carry the refresh token in the body, never a cookie (T7.2, MOB-2). Series 99930. */
describe('auth for the mobile client: body refresh tokens (T7.2)', () => {
  let app: INestApplication;
  const api = () => request(app.getHttpServer());

  async function verifyMobile(to: string) {
    await api()
      .post('/v1/auth/otp')
      .set('X-Forwarded-For', freshIp())
      .send({ phone: to })
      .expect(200);
    const sms = app.get(FakeSmsProvider);
    const code = [...sms.sent]
      .reverse()
      .find((m) => m.to === to)!
      .body.match(/\b(\d{6})\b/)![1];
    return api()
      .post('/v1/auth/verify')
      .set('X-Forwarded-For', freshIp())
      .send({ phone: to, code, client: 'mobile', device: 'Pixel 9' })
      .expect(200);
  }

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(() => app.close());

  it('returns the refresh token in the body and sets no cookie', async () => {
    const res = await verifyMobile(phone(1));
    expect(typeof res.body.refreshToken).toBe('string');
    expect(res.body.refreshToken.length).toBeGreaterThan(20);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(res.body.user.phone).toBe(phone(1));
  });

  it('rotates on refresh, and reuse of the rotated-out token revokes the whole family', async () => {
    const first = (await verifyMobile(phone(2))).body.refreshToken as string;
    const second = await api().post('/v1/auth/refresh').send({ refreshToken: first }).expect(200);
    expect(second.body.refreshToken).not.toBe(first);
    expect(second.headers['set-cookie']).toBeUndefined();
    // The new access token works.
    await api().get('/v1/me').set('Authorization', `Bearer ${second.body.accessToken}`).expect(200);
    // Replaying the old token is theft or a stale device: it fails and burns the live token too.
    await api().post('/v1/auth/refresh').send({ refreshToken: first }).expect(401);
    await api()
      .post('/v1/auth/refresh')
      .send({ refreshToken: second.body.refreshToken })
      .expect(401);
  });

  it('logout with the body token ends the session on that device', async () => {
    const token = (await verifyMobile(phone(3))).body.refreshToken as string;
    await api().post('/v1/auth/logout').send({ refreshToken: token }).expect(204);
    await api().post('/v1/auth/refresh').send({ refreshToken: token }).expect(401);
  });

  it('a web session never receives the token in the body', async () => {
    const to = phone(4);
    await api()
      .post('/v1/auth/otp')
      .set('X-Forwarded-For', freshIp())
      .send({ phone: to })
      .expect(200);
    const sms = app.get(FakeSmsProvider);
    const code = [...sms.sent]
      .reverse()
      .find((m) => m.to === to)!
      .body.match(/\b(\d{6})\b/)![1];
    const res = await api()
      .post('/v1/auth/verify')
      .set('X-Forwarded-For', freshIp())
      .send({ phone: to, code, client: 'web' })
      .expect(200);
    expect(res.body.refreshToken).toBeUndefined();
    expect(String(res.headers['set-cookie'])).toContain('HttpOnly');
  });
});
