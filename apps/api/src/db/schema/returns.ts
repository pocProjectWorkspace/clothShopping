import {
  index,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

import { variants } from './catalogue';
import { orderItems, orders } from './orders';
import { shipments } from './shipments';

export const RETURN_KINDS = ['return', 'exchange'] as const;
export type ReturnKind = (typeof RETURN_KINDS)[number];
export const returnKind = pgEnum('return_kind', RETURN_KINDS);

/** requested → approved → picked_up → received → refunded; or rejected at approval or receipt. */
export const RETURN_STATUSES = [
  'requested',
  'approved',
  'picked_up',
  'received',
  'refunded',
  'rejected',
] as const;
export type ReturnStatus = (typeof RETURN_STATUSES)[number];
export const returnStatus = pgEnum('return_status', RETURN_STATUSES);

export const RETURN_REASONS = [
  'size_fit',
  'damaged',
  'defective',
  'not_as_described',
  'wrong_item',
  'changed_mind',
] as const;
export type ReturnReason = (typeof RETURN_REASONS)[number];

/** What the warehouse found when the parcel came back. */
export const RETURN_CONDITIONS = ['good', 'damaged'] as const;
export type ReturnCondition = (typeof RETURN_CONDITIONS)[number];

/**
 * A return or exchange request (ORD-2). One per request, covering one or more items of a single
 * order, so a shopper can send back part of an order. Settled by a credit note and a refund, or a
 * replacement order for an exchange.
 */
export const returns = pgTable(
  'returns',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id),
    kind: returnKind('kind').notNull(),
    reason: text('reason').$type<ReturnReason>().notNull(),
    note: text('note'),
    /** Private storage keys of the shopper's photos. */
    photos: jsonb('photos').$type<string[]>().notNull().default([]),
    status: returnStatus('status').notNull().default('requested'),
    pickupShipmentId: uuid('pickup_shipment_id').references(() => shipments.id),
    /** Staff's reason when rejecting. */
    decisionNote: text('decision_note'),
    /** The zero-total replacement order an exchange turns into once the parcel is back. */
    exchangeOrderId: uuid('exchange_order_id').references(() => orders.id),
    requestedAt: timestamp('requested_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (t) => [
    index('returns_order_idx').on(t.orderId),
    index('returns_status_idx').on(t.status, t.requestedAt),
  ],
);

export const returnItems = pgTable(
  'return_items',
  {
    returnId: uuid('return_id')
      .notNull()
      .references(() => returns.id, { onDelete: 'cascade' }),
    orderItemId: uuid('order_item_id')
      .notNull()
      .references(() => orderItems.id),
    quantity: smallint('quantity').notNull(),
    condition: text('condition').$type<ReturnCondition>(),
    /** For an exchange: the variant (same product) the shopper wants instead. */
    replacementVariantId: uuid('replacement_variant_id').references(() => variants.id),
  },
  (t) => [primaryKey({ columns: [t.returnId, t.orderItemId] })],
);

export type ReturnRow = typeof returns.$inferSelect;
export type ReturnItemRow = typeof returnItems.$inferSelect;
