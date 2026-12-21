import type { MarketCode } from '@kapda/catalog';
import { sql } from 'drizzle-orm';
import {
  bigint,
  char,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

import { variants } from './catalogue';
import { users } from './identity';
import { markets } from './markets';
import { orders } from './orders';

/** One warehouse per market for now; the order ships as one parcel from it (ORD-1). */
export const warehouses = pgTable('warehouses', {
  id: uuid('id').primaryKey(),
  market: char('market', { length: 2 })
    .notNull()
    .references(() => markets.code)
    .$type<MarketCode>(),
  name: text('name').notNull(),
  address: jsonb('address').$type<Record<string, string>>().notNull().default({}),
  courierPickupCode: text('courier_pickup_code'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Stock per SKU per warehouse (STK-1). Changes only through InventoryService, which writes a
 * stock_movements row in the same transaction; the check keeps reserved within on hand.
 */
export const stockLevels = pgTable(
  'stock_levels',
  {
    variantId: uuid('variant_id')
      .notNull()
      .references(() => variants.id, { onDelete: 'cascade' }),
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id),
    onHand: integer('on_hand').notNull().default(0),
    reserved: integer('reserved').notNull().default(0),
    binLocation: text('bin_location'),
    reorderPoint: integer('reorder_point').notNull().default(0),
    reorderQty: integer('reorder_qty').notNull().default(0),
    /** Weighted average cost in minor units; updated on each receipt (STK-11). */
    avgCost: bigint('avg_cost', { mode: 'number' }).notNull().default(0),
    version: integer('version').notNull().default(0),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.variantId, t.warehouseId] }),
    check(
      'stock_levels_within_hand',
      sql`${t.reserved} <= ${t.onHand} AND ${t.onHand} >= 0 AND ${t.reserved} >= 0`,
    ),
  ],
);

export const STOCK_MOVEMENT_TYPES = [
  'receipt',
  'reserve',
  'release',
  'sale',
  'return_restock',
  'return_writeoff',
  'adjustment',
  'count',
  'transfer_out',
  'transfer_in',
] as const;
export type StockMovementType = (typeof STOCK_MOVEMENT_TYPES)[number];
export const stockMovementType = pgEnum('stock_movement_type', STOCK_MOVEMENT_TYPES);

/** Append-only ledger of every stock change (STK-2). Rows are reversed, never edited. */
export const stockMovements = pgTable(
  'stock_movements',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    variantId: uuid('variant_id')
      .notNull()
      .references(() => variants.id),
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id),
    type: stockMovementType('type').notNull(),
    /** Signed for on-hand changes (receipt +, sale -, adjustment ±); positive for reserve and release. */
    qty: integer('qty').notNull(),
    unitCost: bigint('unit_cost', { mode: 'number' }),
    reason: text('reason'),
    refType: text('ref_type'),
    refId: uuid('ref_id'),
    actorId: uuid('actor_id').references(() => users.id),
    approvedBy: uuid('approved_by').references(() => users.id),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('stock_movements_variant_idx').on(t.variantId, t.warehouseId, t.at),
    index('stock_movements_ref_idx').on(t.refType, t.refId),
  ],
);

export const RESERVATION_STATUSES = ['held', 'released', 'consumed'] as const;
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];
export const reservationStatus = pgEnum('reservation_status', RESERVATION_STATUSES);

/** Units held for an order until it ships (consumed) or is cancelled, fails or times out (released). */
export const stockReservations = pgTable(
  'stock_reservations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    variantId: uuid('variant_id')
      .notNull()
      .references(() => variants.id),
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id),
    qty: integer('qty').notNull(),
    status: reservationStatus('status').notNull().default('held'),
    /** Null while the order is placed; set for pending payment so a job can release it. */
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('stock_reservations_order_idx').on(t.orderId),
    index('stock_reservations_expiry_idx').on(t.status, t.expiresAt),
  ],
);

export type WarehouseRow = typeof warehouses.$inferSelect;
export type StockLevelRow = typeof stockLevels.$inferSelect;
export type StockMovementRow = typeof stockMovements.$inferSelect;
export type StockReservationRow = typeof stockReservations.$inferSelect;
