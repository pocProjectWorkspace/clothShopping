import type { AddressRules, TaxSlab } from '@kapda/catalog';
import {
  bigint,
  boolean,
  char,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const taxKind = pgEnum('tax_kind', ['gst', 'vat']);

/** One row per market. Every market-specific value is read from here, never from code branches. */
export const markets = pgTable('markets', {
  code: char('code', { length: 2 }).primaryKey(),
  name: text('name').notNull(),
  currency: char('currency', { length: 3 }).notNull(),
  locale: text('locale').notNull(),
  /** International dialing prefix, e.g. +91. */
  dialCode: text('dial_code').notNull().default('+91'),
  /** Delivery address validation rules; see AddressRules in @kapda/catalog. */
  addressRules: jsonb('address_rules')
    .$type<AddressRules>()
    .notNull()
    .default({
      regionLabel: 'State',
      regions: [],
      areaRequired: false,
      postalCode: { required: false },
    }),
  taxKind: taxKind('tax_kind').notNull(),
  /** Ordered slabs, lowest ceiling first; see TaxSlab in @kapda/catalog. */
  taxSlabs: jsonb('tax_slabs').$type<TaxSlab[]>().notNull(),
  /** GSTIN (IN) or TRN (AE). Null until the client's registrations are confirmed. */
  storeTaxId: text('store_tax_id'),
  freeDeliveryThreshold: bigint('free_delivery_threshold', { mode: 'number' }).notNull(),
  deliveryFee: bigint('delivery_fee', { mode: 'number' }).notNull(),
  returnWindowDays: integer('return_window_days').notNull(),
  codAvailable: boolean('cod_available').notNull().default(true),
  /** Largest order total collectable at the door, in minor units; null means no cap. */
  codMaxOrderValue: bigint('cod_max_order_value', { mode: 'number' }),
  /** Postal prefixes or region/area names where cash on delivery is off; see cod-rules.ts. */
  codExcludedLocations: jsonb('cod_excluded_locations').$type<string[]>().notNull().default([]),
  /** Stock adjustments worth at least this (minor units) need a second approver; 0 disables (STK-7). */
  stockApprovalValue: bigint('stock_approval_value', { mode: 'number' }).notNull().default(0),
  /** Stock adjustments of at least this many units need a second approver; 0 disables. */
  stockApprovalUnits: integer('stock_approval_units').notNull().default(0),
  /** Month (1..12) the financial year starts in; invoices are numbered per year. */
  fyStartMonth: integer('fy_start_month').notNull().default(1),
  deliveryDaysMin: integer('delivery_days_min').notNull(),
  deliveryDaysMax: integer('delivery_days_max').notNull(),
  defaultLocation: text('default_location').notNull(),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type MarketRow = typeof markets.$inferSelect;
export type NewMarketRow = typeof markets.$inferInsert;
