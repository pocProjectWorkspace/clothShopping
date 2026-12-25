import { STOCK_ADJUSTMENT_REASONS } from '@kapda/catalog';
import type { MarketCode, StockCountScope, SupplierContact } from '@kapda/catalog';
import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  char,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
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

export const STOCK_ADJUSTMENT_STATUSES = ['applied', 'pending', 'approved', 'rejected'] as const;
export const stockAdjustmentReason = pgEnum('stock_adjustment_reason', STOCK_ADJUSTMENT_REASONS);
export const stockAdjustmentStatus = pgEnum('stock_adjustment_status', STOCK_ADJUSTMENT_STATUSES);

/**
 * Manual adjustment requests (STK-7). Small ones apply at once; those above the market's approval
 * value or unit count wait for a different admin. The movement carries `approved_by` when applied.
 */
export const stockAdjustments = pgTable(
  'stock_adjustments',
  {
    id: uuid('id').primaryKey(),
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id),
    variantId: uuid('variant_id')
      .notNull()
      .references(() => variants.id),
    delta: integer('delta').notNull(),
    reason: stockAdjustmentReason('reason').notNull(),
    note: text('note'),
    /** |delta| × weighted average cost when requested, minor units. */
    value: bigint('value', { mode: 'number' }).notNull().default(0),
    status: stockAdjustmentStatus('status').notNull(),
    requestedBy: uuid('requested_by')
      .notNull()
      .references(() => users.id),
    decidedBy: uuid('decided_by').references(() => users.id),
    decisionNote: text('decision_note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
  },
  (t) => [index('stock_adjustments_status_idx').on(t.warehouseId, t.status, t.createdAt)],
);

export const STOCK_COUNT_STATUSES = ['open', 'submitted', 'approved', 'cancelled'] as const;
export const stockCountStatus = pgEnum('stock_count_status', STOCK_COUNT_STATUSES);

/** A full, bin or category count (STK-8). Approval posts `count` movements for each difference. */
export const stockCounts = pgTable(
  'stock_counts',
  {
    id: uuid('id').primaryKey(),
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id),
    scope: jsonb('scope').$type<StockCountScope>().notNull(),
    status: stockCountStatus('status').notNull().default('open'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    /** Whoever froze the figures; like the opener and the counters, they may not approve. */
    submittedBy: uuid('submitted_by').references(() => users.id),
    approvedBy: uuid('approved_by').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
  },
  (t) => [index('stock_counts_status_idx').on(t.warehouseId, t.status, t.createdAt)],
);

export const stockCountLines = pgTable(
  'stock_count_lines',
  {
    countId: uuid('count_id')
      .notNull()
      .references(() => stockCounts.id, { onDelete: 'cascade' }),
    variantId: uuid('variant_id')
      .notNull()
      .references(() => variants.id),
    /** On hand when the count was opened. */
    expected: integer('expected').notNull(),
    counted: integer('counted'),
    /** Who last entered this line; excluded from approving the count. */
    countedBy: uuid('counted_by').references(() => users.id),
  },
  (t) => [primaryKey({ columns: [t.countId, t.variantId] })],
);

/** Who the store buys from (STK-5). One row per market deployment; currency follows the market. */
export const suppliers = pgTable('suppliers', {
  id: uuid('id').primaryKey(),
  market: char('market', { length: 2 })
    .notNull()
    .references(() => markets.code)
    .$type<MarketCode>(),
  name: text('name').notNull(),
  contact: jsonb('contact').$type<SupplierContact>().notNull().default({}),
  taxId: text('tax_id'),
  currency: char('currency', { length: 3 }).notNull(),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const PURCHASE_ORDER_STATUSES = [
  'draft',
  'sent',
  'partly_received',
  'received',
  'cancelled',
] as const;
export const purchaseOrderStatus = pgEnum('purchase_order_status', PURCHASE_ORDER_STATUSES);

/** PO-IN-000001: numbered from a sequence per market (see the 0023 migration). */
export const purchaseOrders = pgTable(
  'purchase_orders',
  {
    id: uuid('id').primaryKey(),
    number: text('number').notNull().unique(),
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => suppliers.id),
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id),
    status: purchaseOrderStatus('status').notNull().default('draft'),
    expectedAt: date('expected_at'),
    note: text('note'),
    /** Σ qty ordered × unit cost, minor units of the supplier's currency. */
    totalCost: bigint('total_cost', { mode: 'number' }).notNull().default(0),
    /** Closed with less than ordered; the shortfall is ordered − received per line (STK-6). */
    closedShort: boolean('closed_short').notNull().default(false),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('purchase_orders_status_idx').on(t.warehouseId, t.status, t.createdAt)],
);

export const purchaseOrderLines = pgTable(
  'purchase_order_lines',
  {
    id: uuid('id').primaryKey(),
    purchaseOrderId: uuid('purchase_order_id')
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: 'cascade' }),
    variantId: uuid('variant_id')
      .notNull()
      .references(() => variants.id),
    qtyOrdered: integer('qty_ordered').notNull(),
    qtyReceived: integer('qty_received').notNull().default(0),
    unitCost: bigint('unit_cost', { mode: 'number' }).notNull(),
    position: integer('position').notNull().default(0),
  },
  (t) => [
    index('purchase_order_lines_po_idx').on(t.purchaseOrderId),
    check('purchase_order_lines_qty_check', sql`${t.qtyOrdered} > 0 AND ${t.qtyReceived} >= 0`),
  ],
);

/** A delivery against a purchase order (STK-6); lines are what was counted in. */
export const goodsReceipts = pgTable(
  'goods_receipts',
  {
    id: uuid('id').primaryKey(),
    purchaseOrderId: uuid('purchase_order_id')
      .notNull()
      .references(() => purchaseOrders.id),
    receivedBy: uuid('received_by')
      .notNull()
      .references(() => users.id),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
    note: text('note'),
  },
  (t) => [index('goods_receipts_po_idx').on(t.purchaseOrderId, t.receivedAt)],
);

export const goodsReceiptLines = pgTable(
  'goods_receipt_lines',
  {
    receiptId: uuid('receipt_id')
      .notNull()
      .references(() => goodsReceipts.id, { onDelete: 'cascade' }),
    poLineId: uuid('po_line_id')
      .notNull()
      .references(() => purchaseOrderLines.id),
    qty: integer('qty').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.receiptId, t.poLineId] }),
    check('goods_receipt_lines_qty_check', sql`${t.qty} > 0`),
  ],
);

export const STOCK_ALERT_KINDS = ['low', 'out'] as const;
export const stockAlertKind = pgEnum('stock_alert_kind', STOCK_ALERT_KINDS);

/**
 * Low-stock and out-of-stock alerts (STK-10). One open row per SKU and kind; the sweep resolves
 * it when stock recovers and notes when it was mailed.
 */
export const stockAlerts = pgTable(
  'stock_alerts',
  {
    id: uuid('id').primaryKey(),
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id),
    variantId: uuid('variant_id')
      .notNull()
      .references(() => variants.id),
    kind: stockAlertKind('kind').notNull(),
    /** Available units when the alert opened. */
    available: integer('available').notNull(),
    openedAt: timestamp('opened_at', { withTimezone: true }).notNull().defaultNow(),
    emailedAt: timestamp('emailed_at', { withTimezone: true }),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('stock_alerts_open_idx')
      .on(t.warehouseId, t.variantId, t.kind)
      .where(sql`${t.resolvedAt} IS NULL`),
    index('stock_alerts_opened_idx').on(t.warehouseId, t.openedAt),
  ],
);

export type WarehouseRow = typeof warehouses.$inferSelect;
export type SupplierRow = typeof suppliers.$inferSelect;
export type StockAlertRow = typeof stockAlerts.$inferSelect;
export type GoodsReceiptRow = typeof goodsReceipts.$inferSelect;
export type PurchaseOrderRow = typeof purchaseOrders.$inferSelect;
export type PurchaseOrderLineRow = typeof purchaseOrderLines.$inferSelect;
export type StockCountRow = typeof stockCounts.$inferSelect;
export type StockCountLineRow = typeof stockCountLines.$inferSelect;
export type StockAdjustmentRow = typeof stockAdjustments.$inferSelect;
export type StockLevelRow = typeof stockLevels.$inferSelect;
export type StockMovementRow = typeof stockMovements.$inferSelect;
export type StockReservationRow = typeof stockReservations.$inferSelect;
