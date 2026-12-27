import { Inject, Injectable } from '@nestjs/common';
import { CONSENT_PURPOSES, privacyPolicyVersion } from '@kapda/catalog';
import type { ConsentPurpose, MarketCode } from '@kapda/catalog';
import { and, desc, eq, isNull } from 'drizzle-orm';

import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { consents } from '../db/schema';
import { uuidv7 } from '../db/uuid';

export interface ConsentView {
  purpose: ConsentPurpose;
  granted: boolean;
  policyVersion: string | null;
  changedAt: string | null;
}

/**
 * Consent records (T6.9a, DPDP Act and PDPL). A grant is a row stamped with the privacy policy
 * version in force; a withdrawal closes the open row. History stays for the data export.
 */
@Injectable()
export class ConsentsService {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  async list(userId: string): Promise<ConsentView[]> {
    const rows = await this.db
      .select()
      .from(consents)
      .where(eq(consents.userId, userId))
      .orderBy(desc(consents.grantedAt));
    return CONSENT_PURPOSES.map((purpose) => {
      const latest = rows.find((r) => r.purpose === purpose);
      if (!latest) return { purpose, granted: false, policyVersion: null, changedAt: null };
      const granted = latest.withdrawnAt === null;
      return {
        purpose,
        granted,
        policyVersion: latest.policyVersion,
        changedAt: (granted ? latest.grantedAt : latest.withdrawnAt!).toISOString(),
      };
    });
  }

  async set(
    userId: string,
    market: MarketCode,
    purpose: ConsentPurpose,
    granted: boolean,
  ): Promise<ConsentView[]> {
    await this.db.transaction(async (tx) => {
      const open = await tx
        .select({ id: consents.id })
        .from(consents)
        .where(
          and(
            eq(consents.userId, userId),
            eq(consents.purpose, purpose),
            isNull(consents.withdrawnAt),
          ),
        )
        .limit(1);
      if (granted && open.length === 0) {
        await tx.insert(consents).values({
          id: uuidv7(),
          userId,
          purpose,
          policyVersion: privacyPolicyVersion(market),
        });
      } else if (!granted && open.length > 0) {
        await tx
          .update(consents)
          .set({ withdrawnAt: new Date() })
          .where(eq(consents.id, open[0]!.id));
      }
    });
    return this.list(userId);
  }
}
