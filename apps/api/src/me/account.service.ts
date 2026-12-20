import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';

import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { consents, refreshTokens } from '../db/schema';
import { UsersRepository } from '../users/users.repository';
import type { User } from '../users/users.repository';
import { AddressesService } from './addresses.service';

/** Personal-data export and deletion (DPDP Act and PDPL). Orders join both in T3.4. */
@Injectable()
export class AccountService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    private readonly users: UsersRepository,
    private readonly addresses: AddressesService,
  ) {}

  async exportData(user: User) {
    const [addressList, consentRows, sessionRows] = await Promise.all([
      this.addresses.list(user.id),
      this.db.select().from(consents).where(eq(consents.userId, user.id)),
      this.db.select().from(refreshTokens).where(eq(refreshTokens.userId, user.id)),
    ]);
    return {
      format: 'kapda-personal-data/1',
      generatedAt: new Date().toISOString(),
      user: {
        id: user.id,
        phone: user.phone,
        name: user.name,
        email: user.email,
        roles: user.roles,
        createdAt: user.createdAt,
      },
      addresses: addressList,
      consents: consentRows.map((c) => ({
        purpose: c.purpose,
        policyVersion: c.policyVersion,
        grantedAt: c.grantedAt,
        withdrawnAt: c.withdrawnAt,
      })),
      sessions: sessionRows.map((s) => ({
        client: s.client,
        device: s.device,
        createdAt: s.createdAt,
        expiresAt: s.expiresAt,
        revokedAt: s.revokedAt,
      })),
    };
  }

  deleteAccount(userId: string): Promise<void> {
    return this.users.anonymise(userId);
  }
}
