import { Inject, Injectable } from '@nestjs/common';
import { t } from '@kapda/catalog';
import { eq } from 'drizzle-orm';

import { APP_CONFIG } from '../config/config';
import type { AppConfig } from '../config/config';
import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { userTotp } from '../db/schema';
import { openSecret, sealSecret } from './secret-box';
import { base32Encode, generateTotpSecret, otpauthUrl, verifyTotp } from './totp';

export type TotpState = 'none' | 'pending' | 'enabled';

/** Staff 2-step verification with an authenticator app. Secrets are encrypted at rest. */
@Injectable()
export class TotpService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async state(userId: string): Promise<TotpState> {
    const row = await this.row(userId);
    if (!row) return 'none';
    return row.enabledAt ? 'enabled' : 'pending';
  }

  /** Starts (or restarts, while not yet confirmed) enrolment. Returns what the authenticator app needs. */
  async enrol(
    userId: string,
    account: string,
  ): Promise<{ secret: string; otpauthUrl: string } | null> {
    const existing = await this.row(userId);
    if (existing?.enabledAt) return null;
    const secret = generateTotpSecret();
    const secretEnc = sealSecret(secret, this.config.totpSecretKey);
    await this.db
      .insert(userTotp)
      .values({ userId, secretEnc })
      .onConflictDoUpdate({ target: userTotp.userId, set: { secretEnc, updatedAt: new Date() } });
    const encoded = base32Encode(secret);
    return { secret: encoded, otpauthUrl: otpauthUrl(encoded, account, t('brand.name')) };
  }

  /** Confirms enrolment with a first valid code. */
  async confirm(userId: string, code: string): Promise<boolean> {
    const row = await this.row(userId);
    if (!row || row.enabledAt) return false;
    if (!verifyTotp(openSecret(row.secretEnc, this.config.totpSecretKey), code)) return false;
    await this.db
      .update(userTotp)
      .set({ enabledAt: new Date(), updatedAt: new Date() })
      .where(eq(userTotp.userId, userId));
    return true;
  }

  async verify(userId: string, code: string): Promise<boolean> {
    const row = await this.row(userId);
    if (!row?.enabledAt) return false;
    return verifyTotp(openSecret(row.secretEnc, this.config.totpSecretKey), code);
  }

  private async row(userId: string) {
    const rows = await this.db.select().from(userTotp).where(eq(userTotp.userId, userId)).limit(1);
    return rows[0] ?? null;
  }
}
