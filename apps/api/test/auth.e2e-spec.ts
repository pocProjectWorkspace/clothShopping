import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { otpKey } from '../src/auth/otp.service';
import { REDIS } from '../src/redis/redis.module';
import type { Redis } from 'ioredis';
import { FakeSmsProvider } from '../src/sms/fake-sms.provider';
import { createTestApp } from './app';

const phone = (n: number) => `+9199900${String(n).padStart(5, '0')}`;
let ipCounter = 0;
const freshIp = () => `10.1.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;

describe('phone OTP sign-in (T2.2)', () => {
  let app: INestApplication;
  let sms: FakeSmsProvider;
  let redis: Redis;
  beforeAll(async () => {
    app = await createTestApp();
    sms = app.get(FakeSmsProvider);
    redis = app.get(REDIS);
  });
  afterAll(() => app.close());

  const api = () => request(app.getHttpServer());
  const requestOtp = (to: string, ip = freshIp()) =>
    api().post('/v1/auth/otp').set('X-Forwarded-For', ip).send({ phone: to });
  const lastCode = (to: string): string => {
    const msg = [...sms.sent].reverse().find((m) => m.to === to);
    const code = msg?.body.match(/\b(\d{6})\b/)?.[1];
    if (!code) throw new Error(`no OTP sent to ${to}`);
    return code;
  };

  it('sends a six-digit code by SMS through the market provider and signs a new user up', async () => {
    const to = phone(1);
    const res = await requestOtp(to).expect(200);
    expect(res.body).toEqual({ phone: to, expiresInSeconds: 300 });
    const sent = sms.sent.find((m) => m.to === to);
    expect(sent).toMatchObject({ market: 'IN' });
    expect(sent!.body).toMatch(/\b\d{6}\b/);

    const verify = await api()
      .post('/v1/auth/verify')
      .send({ phone: to, code: lastCode(to) })
      .expect(200);
    expect(verify.body).toMatchObject({
      isNew: true,
      user: { phone: to, roles: ['shopper'], name: null },
    });
    expect(verify.body.user.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('signs an existing user in without creating another account', async () => {
    const to = phone(2);
    await requestOtp(to).expect(200);
    const first = await api()
      .post('/v1/auth/verify')
      .send({ phone: to, code: lastCode(to) })
      .expect(200);
    await requestOtp(to).expect(200);
    const second = await api()
      .post('/v1/auth/verify')
      .send({ phone: to, code: lastCode(to) })
      .expect(200);
    expect(second.body.isNew).toBe(false);
    expect(second.body.user.id).toBe(first.body.user.id);
  });

  it('normalises a national number using the market dial code and sends it there', async () => {
    const res = await requestOtp('050 123 4567').set('X-Market', 'AE').expect(200);
    expect(res.body.phone).toBe('+971501234567');
    expect(sms.sent.at(-1)).toMatchObject({ to: '+971501234567', market: 'AE' });
  });

  it('rejects a wrong code, counts attempts and locks the challenge after five', async () => {
    const to = phone(3);
    await requestOtp(to).expect(200);
    const good = lastCode(to);
    const wrong = good === '000000' ? '000001' : '000000';
    for (let left = 4; left >= 1; left--) {
      const res = await api()
        .post('/v1/auth/verify')
        .set('X-Forwarded-For', freshIp())
        .send({ phone: to, code: wrong })
        .expect(401);
      expect(res.body).toMatchObject({ reason: 'wrong_code', attemptsLeft: left });
    }
    const last = await api()
      .post('/v1/auth/verify')
      .set('X-Forwarded-For', freshIp())
      .send({ phone: to, code: wrong })
      .expect(401);
    expect(last.body).toMatchObject({ reason: 'too_many_attempts' });
    // Even the right code no longer works: the challenge is gone.
    const after = await api()
      .post('/v1/auth/verify')
      .set('X-Forwarded-For', freshIp())
      .send({ phone: to, code: good })
      .expect(401);
    expect(after.body.reason).toBe('expired');
  });

  it('never allows more than five guesses even when they arrive at the same time', async () => {
    const to = phone(7);
    await requestOtp(to).expect(200);
    const good = lastCode(to);
    const wrong = good === '000000' ? '000001' : '000000';
    const ip = freshIp();
    const results = await Promise.all(
      Array.from({ length: 20 }, () =>
        api().post('/v1/auth/verify').set('X-Forwarded-For', ip).send({ phone: to, code: wrong }),
      ),
    );
    const wrongCode = results.filter((r) => r.body.reason === 'wrong_code').length;
    expect(wrongCode).toBeLessThanOrEqual(4);
    expect(results.every((r) => r.status === 401)).toBe(true);
    const after = await api()
      .post('/v1/auth/verify')
      .set('X-Forwarded-For', freshIp())
      .send({ phone: to, code: good })
      .expect(401);
    expect(after.body.reason).toBe('expired');
  });

  it('rejects an expired code and a code that was never requested', async () => {
    const to = phone(4);
    await requestOtp(to).expect(200);
    const code = lastCode(to);
    expect(await redis.ttl(otpKey('IN', to))).toBeGreaterThan(290);
    await redis.pexpire(otpKey('IN', to), 1);
    await new Promise((r) => setTimeout(r, 5));
    const res = await api()
      .post('/v1/auth/verify')
      .set('X-Forwarded-For', freshIp())
      .send({ phone: to, code })
      .expect(401);
    expect(res.body.reason).toBe('expired');
    const none = await api()
      .post('/v1/auth/verify')
      .send({ phone: phone(5), code: '123456' })
      .expect(401);
    expect(none.body.reason).toBe('expired');
  });

  it('allows five requests an hour per number, then answers 429 with a retry hint', async () => {
    const to = phone(6);
    for (let i = 0; i < 5; i++) await requestOtp(to).expect(200);
    const res = await requestOtp(to).expect(429);
    expect(res.body).toMatchObject({ statusCode: 429, error: 'Too Many Requests' });
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('allows five requests an hour per IP address across numbers', async () => {
    const ip = freshIp();
    for (let i = 10; i < 15; i++) await requestOtp(phone(i), ip).expect(200);
    await requestOtp(phone(15), ip).expect(429);
    await requestOtp(phone(15)).expect(200); // another IP is fine
  });

  it('validates the body', async () => {
    const bad = await requestOtp('12').expect(400);
    expect(bad.body.issues[0].path).toEqual(['phone']);
    await api()
      .post('/v1/auth/verify')
      .send({ phone: phone(1), code: '12a' })
      .expect(400);
  });
});
