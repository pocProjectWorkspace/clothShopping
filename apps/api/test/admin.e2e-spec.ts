import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { base32Decode, totp } from '../src/auth/totp';
import { FakeSmsProvider } from '../src/sms/fake-sms.provider';
import { UsersRepository } from '../src/users/users.repository';
import { createTestApp } from './app';

const phone = (n: number) => `+9199700${String(n).padStart(5, '0')}`;
let ipCounter = 0;
const freshIp = () => `10.3.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;

describe('roles guard and staff 2-step verification (T2.4)', () => {
  let app: INestApplication;
  let sms: FakeSmsProvider;
  let users: UsersRepository;
  beforeAll(async () => {
    app = await createTestApp();
    sms = app.get(FakeSmsProvider);
    users = app.get(UsersRepository);
  });
  afterAll(() => app.close());

  const api = () => request(app.getHttpServer());
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function signIn(to: string) {
    await api()
      .post('/v1/auth/otp')
      .set('X-Forwarded-For', freshIp())
      .send({ phone: to })
      .expect(200);
    const code = [...sms.sent]
      .reverse()
      .find((m) => m.to === to)!
      .body.match(/\b(\d{6})\b/)![1];
    const res = await api()
      .post('/v1/auth/verify')
      .set('X-Forwarded-For', freshIp())
      .send({ phone: to, code, client: 'mobile' })
      .expect(200);
    return res.body as { accessToken: string; refreshToken: string; user: { id: string } };
  }

  async function enrolAndStepUp(accessToken: string) {
    const enrol = await api().post('/v1/auth/totp/enrol').set(bearer(accessToken)).expect(200);
    expect(enrol.body.otpauthUrl).toMatch(/^otpauth:\/\/totp\//);
    const secret = base32Decode(enrol.body.secret);
    await api()
      .post('/v1/auth/totp/confirm')
      .set(bearer(accessToken))
      .send({ code: totp(secret) })
      .expect(204);
    const stepUp = await api()
      .post('/v1/auth/totp/verify')
      .set(bearer(accessToken))
      .send({ code: totp(secret) })
      .expect(200);
    return { secret, ...(stepUp.body as { accessToken: string; refreshToken: string }) };
  }

  it('a shopper gets 403 on /admin/*, and no token gets 401', async () => {
    const shopper = await signIn(phone(1));
    const res = await api().get('/v1/admin/me').set(bearer(shopper.accessToken)).expect(403);
    expect(res.body).toMatchObject({ statusCode: 403, error: 'Forbidden' });
    await api().get('/v1/admin/staff').set(bearer(shopper.accessToken)).expect(403);
    await api().get('/v1/admin/me').expect(401);
    // Shoppers cannot enrol in 2-step verification either; it is a staff feature.
    await api().post('/v1/auth/totp/enrol').set(bearer(shopper.accessToken)).expect(403);
  });

  it('staff without 2-step verification is told to enrol, then to verify, before /admin opens', async () => {
    const staff = await signIn(phone(2));
    await users.grantRole(staff.user.id, 'catalogue');
    // Roles are read fresh from the database, not from the token issued before the grant.
    const needsEnrol = await api().get('/v1/admin/me').set(bearer(staff.accessToken)).expect(403);
    expect(needsEnrol.body.reason).toBe('totp_enrolment_required');

    const enrol = await api()
      .post('/v1/auth/totp/enrol')
      .set(bearer(staff.accessToken))
      .expect(200);
    const secret = base32Decode(enrol.body.secret);
    await api()
      .post('/v1/auth/totp/confirm')
      .set(bearer(staff.accessToken))
      .send({ code: '000000' })
      .expect(401);
    await api()
      .post('/v1/auth/totp/confirm')
      .set(bearer(staff.accessToken))
      .send({ code: totp(secret) })
      .expect(204);

    const needsVerify = await api().get('/v1/admin/me').set(bearer(staff.accessToken)).expect(403);
    expect(needsVerify.body.reason).toBe('totp_required');

    await api()
      .post('/v1/auth/totp/verify')
      .set(bearer(staff.accessToken))
      .send({ code: '000000' })
      .expect(401);
    const stepUp = await api()
      .post('/v1/auth/totp/verify')
      .set(bearer(staff.accessToken))
      .send({ code: totp(secret) })
      .expect(200);
    const me = await api().get('/v1/admin/me').set(bearer(stepUp.body.accessToken)).expect(200);
    expect(me.body.roles).toEqual(expect.arrayContaining(['catalogue']));
    expect(me.body.amr).toEqual(['otp', 'totp']);
  });

  it('@Roles narrows by role: a catalogue user is not an admin', async () => {
    const staff = await signIn(phone(3));
    await users.grantRole(staff.user.id, 'catalogue');
    const session = await enrolAndStepUp(staff.accessToken);
    await api().get('/v1/admin/me').set(bearer(session.accessToken)).expect(200);
    await api().get('/v1/admin/staff').set(bearer(session.accessToken)).expect(403);
    await users.grantRole(staff.user.id, 'admin');
    const list = await api().get('/v1/admin/staff').set(bearer(session.accessToken)).expect(200);
    expect(list.body.items.some((u: { id: string }) => u.id === staff.user.id)).toBe(true);
  });

  it('the verified step survives a refresh, and a fresh sign-in needs it again', async () => {
    const staff = await signIn(phone(4));
    await users.grantRole(staff.user.id, 'support');
    const session = await enrolAndStepUp(staff.accessToken);
    const refreshed = await api()
      .post('/v1/auth/refresh')
      .send({ refreshToken: session.refreshToken })
      .expect(200);
    await api().get('/v1/admin/me').set(bearer(refreshed.body.accessToken)).expect(200);

    const again = await signIn(phone(4));
    const res = await api().get('/v1/admin/me').set(bearer(again.accessToken)).expect(403);
    expect(res.body.reason).toBe('totp_required');
  });
});
