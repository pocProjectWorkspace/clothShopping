import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestApp } from './app';
import { bearer, signIn } from './helpers';

describe('POST /v1/dev/staff (fake SMS only, T5.1b)', () => {
  let app: INestApplication;
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(() => app.close());

  it('grants a role to a phone, creating the account, so the console can be tested', async () => {
    const res = await api()
      .post('/v1/dev/staff')
      .send({ phone: '9940200001', role: 'warehouse' })
      .expect(200);
    expect(res.body.roles).toContain('warehouse');
    // The same number now signs in as staff and is asked for 2-step verification.
    const session = await signIn(app, '+919940200001');
    const profile = await api().get('/v1/me').set(bearer(session.accessToken)).expect(200);
    expect(profile.body.roles).toContain('warehouse');
    const me = await api().get('/v1/admin/me').set(bearer(session.accessToken)).expect(403);
    expect(me.body.reason).toBe('totp_enrolment_required');
    await api().post('/v1/dev/staff').send({ phone: '9940200001', role: 'owner' }).expect(400);
  });
});
