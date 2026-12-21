import {
  bigint,
  boolean,
  char,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import { users } from './identity';
import { markets } from './markets';
import { orders } from './orders';

export const couponKind = pgEnum('coupon_kind', ['flat', 'percent']);

/** Per-market coupons. Value is minor units for flat coupons and a whole percent otherwise. */
export const coupons = pgTable(
  'coupons',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    market: char('market', { length: 2 })
      .notNull()
      .references(() => markets.code),
    code: text('code').notNull(),
    kind: couponKind('kind').notNull(),
    value: bigint('value', { mode: 'number' }).notNull(),
    maxDiscount: bigint('max_discount', { mode: 'number' }),
    minOrder: bigint('min_order', { mode: 'number' }).notNull().default(0),
    startsAt: timestamp('starts_at', { withTimezone: true }),
    endsAt: timestamp('ends_at', { withTimezone: true }),
    /** Total redemptions allowed across all shoppers; null means unlimited. */
    usageLimit: integer('usage_limit'),
    /** Redemptions allowed per shopper; null means unlimited. */
    perUserLimit: integer('per_user_limit'),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('coupons_market_code_idx').on(t.market, t.code)],
);

/** One row per order that used a coupon; written when an order is placed (T3.5). */
export const couponRedemptions = pgTable(
  'coupon_redemptions',
  {
    couponId: uuid('coupon_id')
      .notNull()
      .references(() => coupons.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    redeemedAt: timestamp('redeemed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.couponId, t.orderId] })],
);

export type CouponRow = typeof coupons.$inferSelect;
export type NewCouponRow = typeof coupons.$inferInsert;
