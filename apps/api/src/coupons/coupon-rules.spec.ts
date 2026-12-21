import { describe, expect, it } from 'vitest';

import { evaluateCoupon } from './coupon-rules';
import type { CouponFacts } from './coupon-rules';

const now = new Date('2026-12-21T10:00:00Z');
const base: CouponFacts = {
  coupon: {
    code: 'SAVE50',
    kind: 'flat',
    value: 5000,
    maxDiscount: null,
    minOrder: 49900,
    startsAt: null,
    endsAt: null,
    usageLimit: null,
    perUserLimit: null,
    active: true,
  },
  now,
  totalUses: 0,
  userUses: null,
};

describe('evaluateCoupon', () => {
  it('turns a live coupon into a pricing rule', () => {
    expect(evaluateCoupon(base)).toEqual({
      ok: true,
      rule: { code: 'SAVE50', kind: 'flat', value: 5000, minOrder: 49900 },
    });
  });

  it('carries the percent cap through', () => {
    const facts = {
      ...base,
      coupon: {
        ...base.coupon,
        code: 'TEN',
        kind: 'percent' as const,
        value: 10,
        maxDiscount: 20000,
      },
    };
    expect(evaluateCoupon(facts)).toEqual({
      ok: true,
      rule: { code: 'TEN', kind: 'percent', value: 10, minOrder: 49900, maxDiscount: 20000 },
    });
  });

  it('is unknown when inactive or not yet started, so future codes do not leak', () => {
    expect(evaluateCoupon({ ...base, coupon: { ...base.coupon, active: false } })).toEqual({
      ok: false,
      reason: 'unknown',
    });
    const later = new Date(now.getTime() + 60_000);
    expect(evaluateCoupon({ ...base, coupon: { ...base.coupon, startsAt: later } })).toEqual({
      ok: false,
      reason: 'unknown',
    });
  });

  it('is expired once endsAt has passed', () => {
    const earlier = new Date(now.getTime() - 1);
    expect(evaluateCoupon({ ...base, coupon: { ...base.coupon, endsAt: earlier } })).toEqual({
      ok: false,
      reason: 'expired',
    });
  });

  it('stops at the total usage limit and at the per-user limit when the user is known', () => {
    expect(
      evaluateCoupon({ ...base, coupon: { ...base.coupon, usageLimit: 2 }, totalUses: 2 }),
    ).toEqual({ ok: false, reason: 'limit_reached' });
    expect(
      evaluateCoupon({ ...base, coupon: { ...base.coupon, perUserLimit: 1 }, userUses: 1 }),
    ).toEqual({ ok: false, reason: 'limit_reached' });
    // A guest's per-user count is unknown; the order step checks it again once they sign in.
    expect(
      evaluateCoupon({ ...base, coupon: { ...base.coupon, perUserLimit: 1 }, userUses: null }).ok,
    ).toBe(true);
  });
});
