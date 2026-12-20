import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { FakeSmsProvider } from '../src/sms/fake-sms.provider';
import { createTestApp } from './app';

const phone = (n: number) => `+9199600${String(n).padStart(5, '0')}`;
let ipCounter = 0;
const freshIp = () => `10.4.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;

const inAddress = {
  name: 'Asha Rao',
  phone: '+919876543210',
  line1: '12 MG Road',
  line2: 'Flat 4B',
  city: 'Bengaluru',
  region: 'Karnataka',
  postalCode: '560001',
};
const aeAddress = {
  name: 'Noor Ali',
  phone: '+971501234567',
  line1: 'Villa 7, Street 12',
  area: 'Al Barsha',
  city: 'Dubai',
  region: 'Dubai',
};

describe('account API (T2.5)', () => {
  let app: INestApplication;
  let sms: FakeSmsProvider;
  beforeAll(async () => {
    app = await createTestApp();
    sms = app.get(FakeSmsProvider);
  });
  afterAll(() => app.close());

  const api = () => request(app.getHttpServer());
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function signIn(to: string, market: 'IN' | 'AE' = 'IN') {
    await api()
      .post('/v1/auth/otp')
      .set('X-Market', market)
      .set('X-Forwarded-For', freshIp())
      .send({ phone: to })
      .expect(200);
    const code = [...sms.sent]
      .reverse()
      .find((m) => m.to === to)!
      .body.match(/\b(\d{6})\b/)![1];
    const res = await api()
      .post('/v1/auth/verify')
      .set('X-Market', market)
      .set('X-Forwarded-For', freshIp())
      .send({ phone: to, code, client: 'mobile' })
      .expect(200);
    return res.body as { accessToken: string; refreshToken: string; user: { id: string } };
  }

  it('India: validates PIN and state, the first address becomes the default, and only one can be default', async () => {
    const s = await signIn(phone(1));
    const h = bearer(s.accessToken);
    const bad = await api()
      .post('/v1/me/addresses')
      .set(h)
      .send({ ...inAddress, postalCode: undefined })
      .expect(400);
    expect(bad.body.issues.map((i: { path: string[] }) => i.path[0])).toContain('postalCode');
    await api()
      .post('/v1/me/addresses')
      .set(h)
      .send({ ...inAddress, region: 'Atlantis' })
      .expect(400);

    const first = await api().post('/v1/me/addresses').set(h).send(inAddress).expect(201);
    expect(first.body).toMatchObject({ ...inAddress, isDefault: true });
    const second = await api()
      .post('/v1/me/addresses')
      .set(h)
      .send({ ...inAddress, line1: '5 Brigade Road', isDefault: true })
      .expect(201);
    expect(second.body.isDefault).toBe(true);

    const list = await api().get('/v1/me/addresses').set(h).expect(200);
    expect(list.body.items).toHaveLength(2);
    expect(list.body.items.filter((a: { isDefault: boolean }) => a.isDefault)).toHaveLength(1);
    expect(list.body.items[0].id).toBe(second.body.id); // default first

    const patched = await api()
      .patch(`/v1/me/addresses/${first.body.id}`)
      .set(h)
      .send({ landmark: 'Opposite the park', isDefault: true })
      .expect(200);
    expect(patched.body).toMatchObject({ landmark: 'Opposite the park', isDefault: true });
    const after = await api().get('/v1/me/addresses').set(h).expect(200);
    expect(after.body.items.find((a: { id: string }) => a.id === second.body.id).isDefault).toBe(
      false,
    );

    await api().delete(`/v1/me/addresses/${first.body.id}`).set(h).expect(204);
    const remaining = await api().get('/v1/me/addresses').set(h).expect(200);
    expect(remaining.body.items).toHaveLength(1);
    expect(remaining.body.items[0].isDefault).toBe(true); // the survivor is promoted
  });

  it('UAE: requires emirate and area, and ignores a postal code', async () => {
    const s = await signIn('+971500000001', 'AE');
    const h = { ...bearer(s.accessToken), 'X-Market': 'AE' };
    const noArea = await api()
      .post('/v1/me/addresses')
      .set(h)
      .send({ ...aeAddress, area: undefined })
      .expect(400);
    expect(noArea.body.issues.map((i: { path: string[] }) => i.path[0])).toContain('area');
    await api()
      .post('/v1/me/addresses')
      .set(h)
      .send({ ...aeAddress, region: 'Riyadh' })
      .expect(400);
    const ok = await api()
      .post('/v1/me/addresses')
      .set(h)
      .send({ ...aeAddress, postalCode: '00000' })
      .expect(201);
    expect(ok.body).toMatchObject({ ...aeAddress, postalCode: null });
  });

  it('never shows or touches another shopper’s addresses', async () => {
    const a = await signIn(phone(2));
    const b = await signIn(phone(3));
    const created = await api()
      .post('/v1/me/addresses')
      .set(bearer(a.accessToken))
      .send(inAddress)
      .expect(201);
    await api()
      .patch(`/v1/me/addresses/${created.body.id}`)
      .set(bearer(b.accessToken))
      .send({ city: 'X' })
      .expect(404);
    await api()
      .delete(`/v1/me/addresses/${created.body.id}`)
      .set(bearer(b.accessToken))
      .expect(404);
    const list = await api().get('/v1/me/addresses').set(bearer(b.accessToken)).expect(200);
    expect(list.body.items).toEqual([]);
  });

  it('exports everything held about the shopper', async () => {
    const s = await signIn(phone(4));
    await api().post('/v1/me/addresses').set(bearer(s.accessToken)).send(inAddress).expect(201);
    const res = await api().post('/v1/me/data-export').set(bearer(s.accessToken)).expect(200);
    expect(res.body).toMatchObject({
      format: 'kapda-personal-data/1',
      user: { id: s.user.id, phone: phone(4) },
    });
    expect(res.body.addresses).toHaveLength(1);
    expect(Array.isArray(res.body.consents)).toBe(true);
    expect(res.body.sessions.length).toBeGreaterThan(0);
    expect(res.headers['content-disposition']).toMatch(/attachment/);
  });

  it('deletes the account: personal data goes, old sessions die, the next sign-in starts fresh', async () => {
    const s = await signIn(phone(5));
    await api().post('/v1/me/addresses').set(bearer(s.accessToken)).send(inAddress).expect(201);
    await api().delete('/v1/me').set(bearer(s.accessToken)).expect(204);
    await api().get('/v1/me').set(bearer(s.accessToken)).expect(404);
    await api().post('/v1/auth/refresh').send({ refreshToken: s.refreshToken }).expect(401);
    const again = await signIn(phone(5));
    expect(again.user.id).not.toBe(s.user.id);
    const list = await api().get('/v1/me/addresses').set(bearer(again.accessToken)).expect(200);
    expect(list.body.items).toEqual([]);
  });
});
