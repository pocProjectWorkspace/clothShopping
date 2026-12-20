import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { FakeSmsProvider } from '../src/sms/fake-sms.provider';
import { createTestApp } from './app';

const phone = (n: number) => `+9199800${String(n).padStart(5, '0')}`;
let ipCounter = 0;
const freshIp = () => `10.2.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;
const COOKIE = 'kapda_rt';

describe('tokens and sessions (T2.3)', () => {
  let app: INestApplication;
  let sms: FakeSmsProvider;
  beforeAll(async () => {
    app = await createTestApp();
    sms = app.get(FakeSmsProvider);
  });
  afterAll(() => app.close());

  const api = () => request(app.getHttpServer());
  const cookieOf = (res: request.Response): string | undefined => {
    const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
    return raw?.find((c) => c.startsWith(`${COOKIE}=`));
  };
  const cookieValue = (c: string) => c.split(';')[0]!;

  async function signIn(to: string, client?: 'mobile') {
    await api()
      .post('/v1/auth/otp')
      .set('X-Forwarded-For', freshIp())
      .send({ phone: to })
      .expect(200);
    const code = [...sms.sent]
      .reverse()
      .find((m) => m.to === to)!
      .body.match(/\b(\d{6})\b/)![1];
    return api()
      .post('/v1/auth/verify')
      .send(client ? { phone: to, code, client } : { phone: to, code })
      .expect(200);
  }

  it('web: verify answers an access token in the body and the refresh token as a hardened cookie', async () => {
    const res = await signIn(phone(1));
    expect(res.body).toMatchObject({ tokenType: 'Bearer', expiresInSeconds: 900 });
    expect(res.body.accessToken.split('.')).toHaveLength(3);
    expect(res.body.refreshToken).toBeUndefined();
    const cookie = cookieOf(res)!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).toMatch(/Path=\/v1\/auth/);
    expect(cookie).toMatch(/Max-Age=2592000/);
  });

  it('mobile: verify answers both tokens in the body and sets no cookie', async () => {
    const res = await signIn(phone(2), 'mobile');
    expect(res.body.refreshToken).toMatch(/^[A-Za-z0-9_-]{43,}$/);
    expect(cookieOf(res)).toBeUndefined();
  });

  it('the access token opens GET /me; a missing, malformed or forged one does not', async () => {
    const res = await signIn(phone(3));
    const me = await api()
      .get('/v1/me')
      .set('Authorization', `Bearer ${res.body.accessToken}`)
      .expect(200);
    expect(me.body).toMatchObject({ id: res.body.user.id, phone: phone(3), roles: ['shopper'] });
    await api().get('/v1/me').expect(401);
    await api().get('/v1/me').set('Authorization', 'Bearer nope').expect(401);
    const [h, p] = res.body.accessToken.split('.');
    await api().get('/v1/me').set('Authorization', `Bearer ${h}.${p}.AAAA`).expect(401);
  });

  it('web: refresh rotates the cookie and reusing the old one revokes the whole family', async () => {
    const first = await signIn(phone(4));
    const c1 = cookieValue(cookieOf(first)!);
    const second = await api().post('/v1/auth/refresh').set('Cookie', c1).expect(200);
    expect(second.body.accessToken).toBeDefined();
    const c2 = cookieValue(cookieOf(second)!);
    expect(c2).not.toBe(c1);
    // Replay of the rotated-out token: the thief and the real client both lose the session.
    await api().post('/v1/auth/refresh').set('Cookie', c1).expect(401);
    await api().post('/v1/auth/refresh').set('Cookie', c2).expect(401);
    await api().post('/v1/auth/refresh').expect(401);
  });

  it('mobile: refresh takes the token from the body and rotates it', async () => {
    const first = await signIn(phone(5), 'mobile');
    const second = await api()
      .post('/v1/auth/refresh')
      .send({ refreshToken: first.body.refreshToken })
      .expect(200);
    expect(second.body.refreshToken).not.toBe(first.body.refreshToken);
    await api().get('/v1/me').set('Authorization', `Bearer ${second.body.accessToken}`).expect(200);
  });

  it('logout revokes the session and clears the cookie', async () => {
    const res = await signIn(phone(6));
    const c = cookieValue(cookieOf(res)!);
    const out = await api().post('/v1/auth/logout').set('Cookie', c).expect(204);
    expect(cookieOf(out)).toMatch(/Max-Age=0|Expires=Thu, 01 Jan 1970/);
    await api().post('/v1/auth/refresh').set('Cookie', c).expect(401);
    const mobile = await signIn(phone(7), 'mobile');
    await api()
      .post('/v1/auth/logout')
      .send({ refreshToken: mobile.body.refreshToken })
      .expect(204);
    await api()
      .post('/v1/auth/refresh')
      .send({ refreshToken: mobile.body.refreshToken })
      .expect(401);
  });
});
