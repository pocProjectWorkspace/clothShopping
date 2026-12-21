import { Inject, Injectable } from '@nestjs/common';
import type { MarketCode } from '@kapda/catalog';
import { and, count, eq } from 'drizzle-orm';

import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { couponRedemptions, coupons } from '../db/schema';
import { evaluateCoupon } from './coupon-rules';
import type { CouponEvaluation } from './coupon-rules';

/** Looks coupons up in the market's table and applies their terms. */
@Injectable()
export class CouponsService {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  /**
   * Resolves a code the shopper typed. `userId` is known for account carts and at checkout, so
   * per-user limits apply there; a guest's history cannot be checked until they sign in.
   */
  async resolve(market: MarketCode, code: string, userId?: string): Promise<CouponEvaluation> {
    const upper = code.trim().toUpperCase();
    const [row] = await this.db
      .select()
      .from(coupons)
      .where(and(eq(coupons.market, market), eq(coupons.code, upper)));
    if (!row) return { ok: false, reason: 'unknown' };

    const needsTotal = row.usageLimit !== null;
    const needsUser = row.perUserLimit !== null && userId !== undefined;
    const [totalUses, userUses] = await Promise.all([
      needsTotal ? this.uses(row.id) : 0,
      needsUser ? this.uses(row.id, userId) : null,
    ]);
    return evaluateCoupon({ coupon: row, now: new Date(), totalUses, userUses });
  }

  private async uses(couponId: string, userId?: string): Promise<number> {
    const where = userId
      ? and(eq(couponRedemptions.couponId, couponId), eq(couponRedemptions.userId, userId))
      : eq(couponRedemptions.couponId, couponId);
    const [row] = await this.db.select({ n: count() }).from(couponRedemptions).where(where);
    return row?.n ?? 0;
  }
}
