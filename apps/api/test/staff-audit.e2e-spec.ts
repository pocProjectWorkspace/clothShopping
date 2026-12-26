import type { INestApplication } from '@nestjs/common';
import type { AuditPageView, PublicUserView } from '@kapda/catalog';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { FakeSmsProvider } from '../src/sms/fake-sms.provider';
import { UsersRepository } from '../src/users/users.repository';
import { createTestApp } from './app';
import { freshIp, staffSession } from './helpers';

/** Phone series 99860. Invites +919986000010 and +919986000011 and leaves them as staff (nobody counts staff). */
describe('staff and audit (T5.10, ADM-2)', () => {
  let app: INestApplication;
  let admin: Record<string, string>;
  let adminId: string;
  let support: Record<string, string>;
  const api = () => request(app.getHttpServer());
  const invitee = '+919986000010';

  beforeAll(async () => {
    app = await createTestApp();
    admin = await staffSession(app, '+919986000001', 'admin');
    adminId = (await api().get('/v1/me').set(admin).expect(200)).body.id as string;
    support = await staffSession(app, '+919986000002', 'support');
  });
  afterAll(() => app.close());

  it('an admin invites a colleague by phone with roles, and they are told by SMS', async () => {
    await api()
      .post('/v1/admin/staff/invites')
      .set(support)
      .send({ phone: '99860 00010', roles: ['warehouse'] })
      .expect(403);
    await api()
      .post('/v1/admin/staff/invites')
      .set(admin)
      .send({ phone: 'not a phone', roles: ['warehouse'] })
      .expect(400);
    await api()
      .post('/v1/admin/staff/invites')
      .set(admin)
      .send({ phone: '99860 00010', roles: [] })
      .expect(400);
    await api()
      .post('/v1/admin/staff/invites')
      .set(admin)
      .send({ phone: '99860 00010', roles: ['shopper'] })
      .expect(400);

    const invited = (
      await api()
        .post('/v1/admin/staff/invites')
        .set(admin)
        .send({ phone: '99860 00010', roles: ['warehouse', 'support'], name: 'Priya' })
        .expect(201)
    ).body as PublicUserView;
    expect(invited.phone).toBe(invitee);
    expect(invited.name).toBe('Priya');
    expect([...invited.roles].sort()).toEqual(['shopper', 'support', 'warehouse']);

    const sms = app.get(FakeSmsProvider).sent.filter((m) => m.to === invitee);
    expect(sms.length).toBe(1);
    expect(sms[0]!.body).toMatch(/staff console/i);
    expect(sms[0]!.body).toContain('http');

    // Inviting again adds roles and keeps the account.
    const again = (
      await api()
        .post('/v1/admin/staff/invites')
        .set(admin)
        .send({ phone: invitee, roles: ['finance'] })
        .expect(201)
    ).body as PublicUserView;
    expect(again.id).toBe(invited.id);
    expect([...again.roles].sort()).toEqual(['finance', 'shopper', 'support', 'warehouse']);

    const list = (await api().get('/v1/admin/staff').set(admin).expect(200)).body as {
      items: PublicUserView[];
    };
    expect(list.items.some((u) => u.id === invited.id)).toBe(true);
  });

  it('an admin changes roles (not their own admin role), and open sessions end', async () => {
    const user = (await app.get(UsersRepository).findByPhone(invitee))!;
    await api()
      .patch(`/v1/admin/staff/${user.id}/roles`)
      .set(support)
      .send({ roles: ['finance'] })
      .expect(403);
    const changed = (
      await api()
        .patch(`/v1/admin/staff/${user.id}/roles`)
        .set(admin)
        .send({ roles: ['finance'] })
        .expect(200)
    ).body as PublicUserView;
    expect([...changed.roles].sort()).toEqual(['finance', 'shopper']);

    // Removing every staff role takes the person off the staff list.
    const none = (
      await api()
        .patch(`/v1/admin/staff/${user.id}/roles`)
        .set(admin)
        .send({ roles: [] })
        .expect(200)
    ).body as PublicUserView;
    expect(none.roles).toEqual(['shopper']);
    const list = (await api().get('/v1/admin/staff').set(admin).expect(200)).body as {
      items: PublicUserView[];
    };
    expect(list.items.some((u) => u.id === user.id)).toBe(false);

    const self = await api()
      .patch(`/v1/admin/staff/${adminId}/roles`)
      .set(admin)
      .send({ roles: ['support'] })
      .expect(409);
    expect(self.body.reason).toBe('cannot_demote_self');
    await api()
      .patch('/v1/admin/staff/00000000-0000-7000-8000-000000000000/roles')
      .set(admin)
      .send({ roles: ['support'] })
      .expect(404);

    // A role change ends the person's sessions: their refresh token no longer works.
    const colleague = (
      await api()
        .post('/v1/auth/otp')
        .set('X-Forwarded-For', freshIp(86))
        .send({ phone: '+919986000011' })
        .expect(200)
        .then(() => {
          const code = [...app.get(FakeSmsProvider).sent]
            .reverse()
            .find((m) => m.to === '+919986000011')!
            .body.match(/\b(\d{6})\b/)![1];
          return api()
            .post('/v1/auth/verify')
            .set('X-Forwarded-For', freshIp(86))
            .send({ phone: '+919986000011', code, client: 'mobile' })
            .expect(200);
        })
    ).body as { refreshToken: string; user: { id: string } };
    await api()
      .patch(`/v1/admin/staff/${colleague.user.id}/roles`)
      .set(admin)
      .send({ roles: ['warehouse'] })
      .expect(200);
    await api()
      .post('/v1/auth/refresh')
      .send({ refreshToken: colleague.refreshToken, client: 'mobile' })
      .expect(401);
  });

  it('a demoted admin cannot use a still-valid token to give the role back or invite anyone', async () => {
    const other = await staffSession(app, '+919986000003', 'admin');
    const otherId = (await api().get('/v1/me').set(other).expect(200)).body.id as string;
    await api()
      .patch(`/v1/admin/staff/${otherId}/roles`)
      .set(admin)
      .send({ roles: ['support'] })
      .expect(200);
    // The access token still says admin for up to 15 minutes; RolesGuard re-reads the database.
    await api()
      .patch(`/v1/admin/staff/${otherId}/roles`)
      .set(other)
      .send({ roles: ['admin', 'support'] })
      .expect(403);
    await api()
      .post('/v1/admin/staff/invites')
      .set(other)
      .send({ phone: '99860 00012', roles: ['admin'] })
      .expect(403);
    expect(await app.get(UsersRepository).findByPhone('+919986000012')).toBeNull();
    const fresh = await app.get(UsersRepository).findById(otherId);
    expect([...fresh!.roles].sort()).toEqual(['shopper', 'support']);
  });

  it('the audit log lists staff actions with filters and paging, for admins only', async () => {
    await api().get('/v1/admin/audit').set(support).expect(403);
    const user = (await app.get(UsersRepository).findByPhone(invitee))!;

    const page = (
      await api()
        .get('/v1/admin/audit')
        .set(admin)
        .query({ entity: 'user', entityId: user.id })
        .expect(200)
    ).body as AuditPageView;
    expect(page.total).toBeGreaterThanOrEqual(4);
    expect(page.items.map((e) => e.action)).toEqual([
      'staff.roles',
      'staff.roles',
      'staff.invite',
      'staff.invite',
    ]);
    const first = page.items[0]!;
    expect(first.actor).toMatchObject({ id: adminId });
    expect(first.actor.phone).toMatch(/^\+91•+0001$/);
    expect(first.before).toEqual({ roles: ['finance'] });
    expect(first.after).toEqual({ roles: [] });
    expect(page.entities).toContain('user');

    const byAction = (
      await api()
        .get('/v1/admin/audit')
        .set(admin)
        .query({ action: 'staff.invite', actorId: adminId, pageSize: 1 })
        .expect(200)
    ).body as AuditPageView;
    expect(byAction.items).toHaveLength(1);
    expect(byAction.pageSize).toBe(1);
    expect(byAction.total).toBeGreaterThanOrEqual(2);
    expect(byAction.items[0]!.action).toBe('staff.invite');

    const future = (
      await api()
        .get('/v1/admin/audit')
        .set(admin)
        .query({ from: new Date(Date.now() + 60_000).toISOString() })
        .expect(200)
    ).body as AuditPageView;
    expect(future.total).toBe(0);
    await api().get('/v1/admin/audit').set(admin).query({ from: 'yesterday' }).expect(400);
  });
});
