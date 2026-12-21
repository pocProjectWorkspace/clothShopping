import type { CouponRule } from '@kapda/catalog';

/** The columns of a coupons row that decide whether it applies. */
export interface CouponTerms {
  code: string;
  kind: 'flat' | 'percent';
  value: number;
  maxDiscount: number | null;
  minOrder: number;
  startsAt: Date | null;
  endsAt: Date | null;
  usageLimit: number | null;
  perUserLimit: number | null;
  active: boolean;
}

export interface CouponFacts {
  coupon: CouponTerms;
  now: Date;
  /** Redemptions so far across all shoppers. */
  totalUses: number;
  /** This shopper's redemptions, or null for a guest whose history is unknown. */
  userUses: number | null;
}

export type CouponRefusal = 'unknown' | 'expired' | 'limit_reached';

export type CouponEvaluation =
  { ok: true; rule: CouponRule } | { ok: false; reason: CouponRefusal };

/**
 * Decides whether a coupon can be used right now. Inactive and not-yet-started coupons look
 * exactly like codes that do not exist, so a shopper cannot discover a future campaign.
 */
export function evaluateCoupon({
  coupon,
  now,
  totalUses,
  userUses,
}: CouponFacts): CouponEvaluation {
  if (!coupon.active) return { ok: false, reason: 'unknown' };
  if (coupon.startsAt && coupon.startsAt.getTime() > now.getTime()) {
    return { ok: false, reason: 'unknown' };
  }
  if (coupon.endsAt && coupon.endsAt.getTime() <= now.getTime()) {
    return { ok: false, reason: 'expired' };
  }
  if (coupon.usageLimit !== null && totalUses >= coupon.usageLimit) {
    return { ok: false, reason: 'limit_reached' };
  }
  if (coupon.perUserLimit !== null && userUses !== null && userUses >= coupon.perUserLimit) {
    return { ok: false, reason: 'limit_reached' };
  }
  const rule: CouponRule = {
    code: coupon.code,
    kind: coupon.kind,
    value: coupon.value,
    minOrder: coupon.minOrder,
  };
  if (coupon.maxDiscount !== null) rule.maxDiscount = coupon.maxDiscount;
  return { ok: true, rule };
}
