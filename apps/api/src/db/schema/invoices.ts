import type { MarketCode } from '@kapda/catalog';
import { sql } from 'drizzle-orm';
import {
  char,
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

import { markets } from './markets';
import { orders } from './orders';

export const INVOICE_KINDS = ['invoice', 'credit_note'] as const;
export type InvoiceKind = (typeof INVOICE_KINDS)[number];
export const invoiceKind = pgEnum('invoice_kind', INVOICE_KINDS);

export interface InvoiceTotals {
  currency: string;
  subtotal: number;
  couponDiscount: number;
  deliveryFee: number;
  taxTotal: number;
  total: number;
}

/** A tax invoice per order and a credit note per return (INVC-1). The PDF lives in private storage. */
export const invoices = pgTable(
  'invoices',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id),
    /** Gains its foreign key when the returns table lands (T4.3). */
    returnId: uuid('return_id'),
    kind: invoiceKind('kind').notNull(),
    number: text('number').notNull().unique(),
    totals: jsonb('totals').$type<InvoiceTotals>().notNull(),
    pdfKey: text('pdf_s3_key').notNull(),
    issuedAt: timestamp('issued_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('invoices_one_per_order_idx')
      .on(t.orderId)
      .where(sql`${t.kind} = 'invoice'`),
  ],
);

/** Next sequence number per market and financial year; locked while a number is taken. */
export const invoiceCounters = pgTable(
  'invoice_counters',
  {
    market: char('market', { length: 2 })
      .notNull()
      .references(() => markets.code)
      .$type<MarketCode>(),
    fyLabel: text('fy_label').notNull(),
    next: integer('next').notNull().default(1),
  },
  (t) => [primaryKey({ columns: [t.market, t.fyLabel] })],
);

export type InvoiceRow = typeof invoices.$inferSelect;
