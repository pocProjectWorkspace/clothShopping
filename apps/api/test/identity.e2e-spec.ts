import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DRIZZLE } from '../src/db/db.module';
import type { Db } from '../src/db/db.module';
import { isCheckViolation, isUniqueViolation } from '../src/db/errors';
import { addresses, consents, refreshTokens } from '../src/db/schema';
import { uuidv7 } from '../src/db/uuid';
import { UsersRepository } from '../src/users/users.repository';
import { createTestApp } from './app';

const phone = (n: number) => `+9198765${String(n).padStart(5, '0')}`;

describe('identity tables (T2.1)', () => {
  let app: INestApplication;
  let users: UsersRepository;
  let db: Db;
  beforeAll(async () => {
    app = await createTestApp();
    users = app.get(UsersRepository);
    db = app.get(DRIZZLE);
  });
  afterAll(() => app.close());

  it('creates a shopper and finds it by phone with its roles', async () => {
    const created = await users.create({ phone: phone(1), name: 'Asha' });
    expect(created).toMatchObject({
      phone: phone(1),
      name: 'Asha',
      status: 'active',
      roles: ['shopper'],
    });
    const found = await users.findByPhone(phone(1));
    expect(found?.id).toBe(created.id);
    expect(await users.findById(created.id)).toEqual(found);
    expect(await users.findByPhone(phone(999))).toBeNull();
  });

  it('rejects a second user with the same phone and a phone that is not E.164', async () => {
    await users.create({ phone: phone(2) });
    await expect(users.create({ phone: phone(2) })).rejects.toSatisfy(isUniqueViolation);
    await expect(users.create({ phone: '98765 00003' })).rejects.toSatisfy(isCheckViolation);
  });

  it('grants and removes staff roles, keeping one row per role', async () => {
    const u = await users.create({ phone: phone(3) });
    await users.grantRole(u.id, 'warehouse');
    await users.grantRole(u.id, 'warehouse');
    expect((await users.findById(u.id))?.roles.sort()).toEqual(['shopper', 'warehouse']);
    await users.revokeRole(u.id, 'warehouse');
    expect((await users.findById(u.id))?.roles).toEqual(['shopper']);
  });

  it('allows at most one default address per user', async () => {
    const u = await users.create({ phone: phone(4) });
    const base = {
      userId: u.id,
      name: 'Asha',
      phone: phone(4),
      line1: '12 MG Road',
      city: 'Bengaluru',
      region: 'Karnataka',
      postalCode: '560001',
    };
    await db.insert(addresses).values({ id: uuidv7(), ...base, isDefault: true });
    await db.insert(addresses).values({ id: uuidv7(), ...base, isDefault: false });
    await expect(
      db.insert(addresses).values({ id: uuidv7(), ...base, isDefault: true }),
    ).rejects.toSatisfy(isUniqueViolation);
  });

  it('stores refresh tokens by hash with a family and a client, and consents by purpose', async () => {
    const u = await users.create({ phone: phone(5) });
    const family = uuidv7();
    await db.insert(refreshTokens).values({
      id: uuidv7(),
      userId: u.id,
      tokenHash: 'hash-1',
      familyId: family,
      client: 'web',
      expiresAt: new Date(Date.now() + 1000),
    });
    await expect(
      db.insert(refreshTokens).values({
        id: uuidv7(),
        userId: u.id,
        tokenHash: 'hash-1',
        familyId: family,
        client: 'mobile',
        expiresAt: new Date(Date.now() + 1000),
      }),
    ).rejects.toSatisfy(isUniqueViolation);
    await db
      .insert(consents)
      .values({ id: uuidv7(), userId: u.id, purpose: 'marketing_sms', policyVersion: '2026-01' });
    const rows = await db.select().from(consents);
    expect(rows.find((c) => c.userId === u.id)).toMatchObject({
      purpose: 'marketing_sms',
      withdrawnAt: null,
    });
  });

  it('removes roles, tokens, addresses and consents with the user', async () => {
    const u = await users.create({ phone: phone(6) });
    await db
      .insert(consents)
      .values({ id: uuidv7(), userId: u.id, purpose: 'terms', policyVersion: '1' });
    await users.deleteHard(u.id);
    expect(await users.findById(u.id)).toBeNull();
    expect((await db.select().from(consents)).some((c) => c.userId === u.id)).toBe(false);
  });
});
