import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { CouponView, MarketCode } from '@kapda/catalog';
import { and, asc, count, eq, inArray } from 'drizzle-orm';

import { AuditService } from '../audit/audit.service';
import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { couponRedemptions, coupons } from '../db/schema';
import type { CouponRow } from '../db/schema';
import type { MarketRecord } from '../market/market.types';
import { evaluateCoupon } from './coupon-rules';
import type { CouponEvaluation } from './coupon-rules';

/** Looks coupons up in the market's table and applies their terms. */
@Injectable()
export class CouponsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  /** Every coupon of the market with its redemption count, for the console (T5.9b). */
  async list(market: MarketRecord): Promise<CouponView[]> {
    const rows = await this.db
      .select()
      .from(coupons)
      .where(eq(coupons.market, market.code))
      .orderBy(asc(coupons.code));
    const uses = new Map<string, number>();
    if (rows.length > 0) {
      const counts = await this.db
        .select({ couponId: couponRedemptions.couponId, n: count() })
        .from(couponRedemptions)
        .where(
          inArray(
            couponRedemptions.couponId,
            rows.map((r) => r.id),
          ),
        )
        .groupBy(couponRedemptions.couponId);
      for (const c of counts) uses.set(c.couponId, c.n);
    }
    return rows.map((r) => toCouponView(r, uses.get(r.id) ?? 0));
  }

  async create(market: MarketRecord, input: CouponInput, actor: StaffActor): Promise<CouponView> {
    const code = input.code.trim().toUpperCase();
    const [taken] = await this.db
      .select({ id: coupons.id })
      .from(coupons)
      .where(and(eq(coupons.market, market.code), eq(coupons.code, code)))
      .limit(1);
    if (taken) {
      throw new ConflictException({
        message: 'That code is already in use here',
        reason: 'code_taken',
      });
    }
    const [row] = await this.db.transaction(async (tx) => {
      const inserted = await tx
        .insert(coupons)
        .values({
          market: market.code,
          code,
          kind: input.kind,
          value: input.value,
          maxDiscount: input.maxDiscount ?? null,
          minOrder: input.minOrder ?? 0,
          startsAt: input.startsAt ? new Date(input.startsAt) : null,
          endsAt: input.endsAt ? new Date(input.endsAt) : null,
          usageLimit: input.usageLimit ?? null,
          perUserLimit: input.perUserLimit ?? null,
          active: input.active ?? true,
        })
        .returning();
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'coupon.create',
          entity: 'coupon',
          entityId: inserted[0]!.id,
          after: { ...input, code },
          ip: actor.ip,
        },
        tx,
      );
      return inserted;
    });
    return toCouponView(row!, 0);
  }

  async update(
    market: MarketRecord,
    id: string,
    patch: Partial<Omit<CouponInput, 'code' | 'kind'>>,
    actor: StaffActor,
  ): Promise<CouponView> {
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new NotFoundException('Coupon not found');
    const [before] = await this.db
      .select()
      .from(coupons)
      .where(and(eq(coupons.id, id), eq(coupons.market, market.code)))
      .limit(1);
    if (!before) throw new NotFoundException('Coupon not found');
    const [row] = await this.db.transaction(async (tx) => {
      const updated = await tx
        .update(coupons)
        .set({
          ...(patch.value !== undefined ? { value: patch.value } : {}),
          ...(patch.maxDiscount !== undefined ? { maxDiscount: patch.maxDiscount } : {}),
          ...(patch.minOrder !== undefined ? { minOrder: patch.minOrder } : {}),
          ...(patch.startsAt !== undefined
            ? { startsAt: patch.startsAt ? new Date(patch.startsAt) : null }
            : {}),
          ...(patch.endsAt !== undefined
            ? { endsAt: patch.endsAt ? new Date(patch.endsAt) : null }
            : {}),
          ...(patch.usageLimit !== undefined ? { usageLimit: patch.usageLimit } : {}),
          ...(patch.perUserLimit !== undefined ? { perUserLimit: patch.perUserLimit } : {}),
          ...(patch.active !== undefined ? { active: patch.active } : {}),
          updatedAt: new Date(),
        })
        .where(eq(coupons.id, before.id))
        .returning();
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'coupon.update',
          entity: 'coupon',
          entityId: before.id,
          before: toCouponView(before, 0),
          after: patch,
          ip: actor.ip,
        },
        tx,
      );
      return updated;
    });
    return toCouponView(row!, await this.uses(row!.id));
  }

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

export interface StaffActor {
  id: string;
  ip?: string | undefined;
}

export interface CouponInput {
  code: string;
  kind: 'flat' | 'percent';
  value: number;
  maxDiscount?: number | null;
  minOrder?: number;
  startsAt?: string | null;
  endsAt?: string | null;
  usageLimit?: number | null;
  perUserLimit?: number | null;
  active?: boolean;
}

function toCouponView(row: CouponRow, uses: number): CouponView {
  return {
    id: row.id,
    market: row.market.trim() as CouponView['market'],
    code: row.code,
    kind: row.kind,
    value: row.value,
    maxDiscount: row.maxDiscount,
    minOrder: row.minOrder,
    startsAt: row.startsAt?.toISOString() ?? null,
    endsAt: row.endsAt?.toISOString() ?? null,
    usageLimit: row.usageLimit,
    perUserLimit: row.perUserLimit,
    active: row.active,
    uses,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
