import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import type { MarketCode } from '@kapda/catalog';
import { and, eq, inArray, isNull } from 'drizzle-orm';

import { APP_CONFIG } from '../config/config';
import type { AppConfig } from '../config/config';
import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { refreshTokens } from '../db/schema';
import { uuidv7 } from '../db/uuid';
import { UsersRepository } from '../users/users.repository';
import type { User } from '../users/users.repository';
import { ACCESS_TOKEN_TTL_SECONDS, signAccessToken } from './jwt';
import type { Amr } from './jwt';
import {
  REFRESH_TOKEN_TTL_SECONDS,
  hashRefreshToken,
  newRefreshToken,
  refreshTokenHashes,
} from './refresh-token';

export type TokenClient = 'web' | 'mobile';

export interface TokenPair {
  accessToken: string;
  expiresInSeconds: number;
  refreshToken: string;
  user: User;
  client: TokenClient;
}

/**
 * Issues access tokens and rotating refresh tokens. Refresh tokens are stored as keyed hashes in
 * families: presenting a token that was already rotated out revokes the whole family.
 */
@Injectable()
export class SessionService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly users: UsersRepository,
  ) {}

  /** A brand-new session (after OTP verification). */
  async start(
    user: User,
    market: MarketCode,
    client: TokenClient,
    device?: string,
  ): Promise<TokenPair> {
    return this.issue(user, market, client, uuidv7(), device);
  }

  /** Rotates a refresh token. Reuse of a revoked token revokes its family. */
  async refresh(presented: string, market: MarketCode): Promise<TokenPair> {
    const row = await this.findByToken(presented);
    if (!row) throw new UnauthorizedException('Session expired');
    if (row.revokedAt) {
      await this.revokeFamily(row.familyId);
      throw new UnauthorizedException('Session expired');
    }
    if (row.expiresAt.getTime() <= Date.now()) throw new UnauthorizedException('Session expired');
    const user = await this.users.findById(row.userId);
    if (!user || user.status !== 'active') {
      await this.revokeFamily(row.familyId);
      throw new UnauthorizedException('Session expired');
    }
    await this.db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(eq(refreshTokens.id, row.id));
    return this.issue(
      user,
      market,
      row.client,
      row.familyId,
      row.device ?? undefined,
      row.stepUpAt,
    );
  }

  /** Marks the session as 2-step verified and issues tokens that carry it. */
  async stepUp(user: User, market: MarketCode, familyId: string): Promise<TokenPair> {
    const rows = await this.db
      .select()
      .from(refreshTokens)
      .where(and(eq(refreshTokens.familyId, familyId), isNull(refreshTokens.revokedAt)))
      .limit(1);
    const current = rows[0];
    if (!current || current.userId !== user.id) throw new UnauthorizedException('Session expired');
    await this.db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(eq(refreshTokens.id, current.id));
    return this.issue(
      user,
      market,
      current.client,
      familyId,
      current.device ?? undefined,
      new Date(),
    );
  }

  /** Ends the session the token belongs to. Unknown tokens are ignored so logout is idempotent. */
  async logout(presented: string): Promise<void> {
    const row = await this.findByToken(presented);
    if (row) await this.revokeFamily(row.familyId);
  }

  private async issue(
    user: User,
    market: MarketCode,
    client: TokenClient,
    familyId: string,
    device: string | undefined,
    stepUpAt: Date | null = null,
  ): Promise<TokenPair> {
    const refreshToken = newRefreshToken();
    await this.db.insert(refreshTokens).values({
      id: uuidv7(),
      userId: user.id,
      tokenHash: hashRefreshToken(refreshToken, this.config.jwt.refreshSecret),
      familyId,
      client,
      device: device ?? null,
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000),
      stepUpAt,
    });
    const amr: Amr[] = stepUpAt ? ['otp', 'totp'] : ['otp'];
    const accessToken = await signAccessToken(
      { userId: user.id, roles: user.roles, market, amr, sid: familyId },
      this.config.jwt.secret,
    );
    return { accessToken, expiresInSeconds: ACCESS_TOKEN_TTL_SECONDS, refreshToken, user, client };
  }

  private async findByToken(presented: string) {
    // A token issued before a key rotation is stored under the previous key's hash.
    const hashes = refreshTokenHashes(presented, this.config.jwt.refreshSecret);
    const rows = await this.db
      .select()
      .from(refreshTokens)
      .where(inArray(refreshTokens.tokenHash, hashes))
      .limit(1);
    return rows[0] ?? null;
  }

  private async revokeFamily(familyId: string): Promise<void> {
    await this.db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(refreshTokens.familyId, familyId), isNull(refreshTokens.revokedAt)));
  }
}
