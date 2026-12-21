import type { MarketCode } from '@kapda/catalog';
import {
  bigint,
  char,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

import { variants } from './catalogue';
import { users } from './identity';
import { markets } from './markets';

export const ORDER_STATUSES = [
  'pending_payment',
  'placed',
  'packed',
  'shipped',
  'delivered',
  'cancelled',
  'rto',
  'return_requested',
  'closed',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const orderStatus = pgEnum('order_status', ORDER_STATUSES);

export const PAYMENT_METHODS = ['online', 'cod'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const paymentMethod = pgEnum('payment_method', PAYMENT_METHODS);

/** The delivery address as it was when the order was placed (an AddressView without its default flag). */
export interface AddressSnapshot {
  id?: string;
  name: string;
  phone: string;
  line1: string;
  line2?: string | null;
  landmark?: string | null;
  area?: string | null;
  city: string;
  region: string;
  postalCode?: string | null;
  makani?: string | null;
}

/**
 * One status per order: the store ships the whole order as one parcel from its market's
 * warehouse (ORD-1). Money is in minor units of `currency`. `warehouse_id` gains its foreign
 * key when the warehouses table lands with the inventory module.
 */
export const orders = pgTable(
  'orders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Human-readable, unique per deployment, e.g. IN-0000123. */
    number: text('number').notNull().unique(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    market: char('market', { length: 2 })
      .notNull()
      .references(() => markets.code)
      .$type<MarketCode>(),
    warehouseId: uuid('warehouse_id'),
    currency: char('currency', { length: 3 }).notNull(),
    addressSnapshot: jsonb('address_snapshot').$type<AddressSnapshot>().notNull(),
    status: orderStatus('status').notNull(),
    paymentMethod: paymentMethod('payment_method').notNull(),
    totalMrp: bigint('total_mrp', { mode: 'number' }).notNull(),
    productDiscount: bigint('product_discount', { mode: 'number' }).notNull(),
    couponDiscount: bigint('coupon_discount', { mode: 'number' }).notNull().default(0),
    deliveryFee: bigint('delivery_fee', { mode: 'number' }).notNull().default(0),
    taxTotal: bigint('tax_total', { mode: 'number' }).notNull().default(0),
    total: bigint('total', { mode: 'number' }).notNull(),
    couponCode: text('coupon_code'),
    /** When the order became `placed` (COD at once, online on the verified capture). */
    placedAt: timestamp('placed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('orders_user_idx').on(t.userId, t.createdAt),
    index('orders_status_idx').on(t.market, t.status, t.createdAt),
  ],
);

export const orderItems = pgTable(
  'order_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    variantId: uuid('variant_id')
      .notNull()
      .references(() => variants.id),
    titleSnapshot: text('title_snapshot').notNull(),
    size: text('size').notNull(),
    colour: text('colour').notNull(),
    quantity: smallint('quantity').notNull(),
    unitPrice: bigint('unit_price', { mode: 'number' }).notNull(),
    unitMrp: bigint('unit_mrp', { mode: 'number' }).notNull(),
    /** Tax rate in basis points and the tax included in the line, both snapshots. */
    taxRateBp: integer('tax_rate_bp').notNull().default(0),
    taxAmount: bigint('tax_amount', { mode: 'number' }).notNull().default(0),
  },
  (t) => [index('order_items_order_idx').on(t.orderId)],
);

/** Every status change, with who made it and why. */
export const orderEvents = pgTable(
  'order_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    fromStatus: orderStatus('from_status'),
    toStatus: orderStatus('to_status').notNull(),
    /** Null when the system acted (payment webhook, timeout job). */
    actorId: uuid('actor_id').references(() => users.id),
    reason: text('reason'),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('order_events_order_idx').on(t.orderId, t.at)],
);

export type OrderRow = typeof orders.$inferSelect;
export type NewOrderRow = typeof orders.$inferInsert;
export type OrderItemRow = typeof orderItems.$inferSelect;
export type NewOrderItemRow = typeof orderItems.$inferInsert;
export type OrderEventRow = typeof orderEvents.$inferSelect;
