import type { INestApplication } from '@nestjs/common';
import { privacyPolicyVersion } from '@kapda/catalog';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestApp } from './app';
import { bearer, signIn } from './helpers';

const phone = (n: number) => `+9199920${String(n).padStart(5, '0')}`;

/** Consent records (T6.9a, DPDP Act and PDPL). Phone series 99920. */
describe('consents: GET and PUT /me/consents (T6.9a)', () => {
  let app: INestApplication;
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(() => app.close());

  it('starts with nothing granted, records a grant with the policy version, and a withdrawal', async () => {
    const s = await signIn(app, phone(1));
    const h = bearer(s.accessToken);
    const empty = await api().get('/v1/me/consents').set(h).expect(200);
    expect(empty.body).toEqual({
      items: [
        { purpose: 'marketing', granted: false, policyVersion: null, changedAt: null },
        { purpose: 'analytics', granted: false, policyVersion: null, changedAt: null },
      ],
    });

    const granted = await api()
      .put('/v1/me/consents')
      .set(h)
      .send({ purpose: 'marketing', granted: true })
      .expect(200);
    expect(granted.body.items).toContainEqual(
      expect.objectContaining({
        purpose: 'marketing',
        granted: true,
        policyVersion: privacyPolicyVersion('IN'),
      }),
    );
    // Granting again is a no-op, not a second record.
    await api()
      .put('/v1/me/consents')
      .set(h)
      .send({ purpose: 'marketing', granted: true })
      .expect(200);

    const withdrawn = await api()
      .put('/v1/me/consents')
      .set(h)
      .send({ purpose: 'marketing', granted: false })
      .expect(200);
    expect(withdrawn.body.items).toContainEqual(
      expect.objectContaining({ purpose: 'marketing', granted: false }),
    );

    // The export keeps the history: one grant, later withdrawn.
    const exported = await api().post('/v1/me/data-export').set(h).expect(200);
    const records = exported.body.consents as { purpose: string; withdrawnAt: string | null }[];
    expect(records.filter((r) => r.purpose === 'marketing')).toHaveLength(1);
    expect(records[0]!.withdrawnAt).not.toBeNull();
  });

  it('validates the purpose and needs a signed-in shopper', async () => {
    const s = await signIn(app, phone(2));
    await api()
      .put('/v1/me/consents')
      .set(bearer(s.accessToken))
      .send({ purpose: 'tracking', granted: true })
      .expect(400);
    await api().get('/v1/me/consents').expect(401);
  });
});
