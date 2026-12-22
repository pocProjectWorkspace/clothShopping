import { date, index, jsonb, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { orders } from './orders';

export const SHIPMENT_KINDS = ['forward', 'return'] as const;
export type ShipmentKind = (typeof SHIPMENT_KINDS)[number];
export const shipmentKind = pgEnum('shipment_kind', SHIPMENT_KINDS);

/** Courier-neutral shipment states; each adapter maps the courier's own words onto these. */
export const SHIPMENT_STATUSES = [
  'booked',
  'picked_up',
  'in_transit',
  'out_for_delivery',
  'delivered',
  'failed',
  'rto',
  'cancelled',
] as const;
export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];

/** One parcel booked with a courier (FUL-1): the forward parcel, or a reverse pickup for a return. */
export const shipments = pgTable(
  'shipments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id),
    kind: shipmentKind('kind').notNull(),
    courier: text('courier').notNull(),
    awb: text('awb').notNull().unique(),
    labelKey: text('label_s3_key'),
    status: text('status').$type<ShipmentStatus>().notNull().default('booked'),
    promisedBy: date('promised_by'),
    shippedAt: timestamp('shipped_at', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('shipments_order_idx').on(t.orderId)],
);

/** Every scan the courier reports, in the order received. */
export const shipmentEvents = pgTable(
  'shipment_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    shipmentId: uuid('shipment_id')
      .notNull()
      .references(() => shipments.id, { onDelete: 'cascade' }),
    status: text('status').$type<ShipmentStatus>().notNull(),
    location: text('location'),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
    raw: jsonb('raw'),
  },
  (t) => [index('shipment_events_shipment_idx').on(t.shipmentId, t.at)],
);

export type ShipmentRow = typeof shipments.$inferSelect;
export type ShipmentEventRow = typeof shipmentEvents.$inferSelect;
