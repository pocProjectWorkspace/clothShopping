import { bigint, index, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { orders } from './orders';
import { payments } from './payments';
import { returns } from './returns';

export const REFUND_METHODS = ['original', 'bank', 'wallet'] as const;
export type RefundMethod = (typeof REFUND_METHODS)[number];
export const refundMethod = pgEnum('refund_method', REFUND_METHODS);

/** pending: owed, not yet sent to the gateway; processing: sent; refunded: confirmed; failed: needs a person. */
export const REFUND_STATUSES = ['pending', 'processing', 'refunded', 'failed'] as const;
export type RefundStatus = (typeof REFUND_STATUSES)[number];
export const refundStatus = pgEnum('refund_status', REFUND_STATUSES);

/** Money owed back to a shopper: a prepaid cancellation, an RTO, or an accepted return. */
export const refunds = pgTable(
  'refunds',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id),
    /** Set when the refund comes from a return. */
    returnId: uuid('return_id').references(() => returns.id),
    /** The captured payment the money goes back to, for refunds to the original method. */
    paymentId: uuid('payment_id').references(() => payments.id),
    amount: bigint('amount', { mode: 'number' }).notNull(),
    currency: text('currency').notNull(),
    method: refundMethod('method').notNull(),
    status: refundStatus('status').notNull().default('pending'),
    providerRefundId: text('provider_refund_id'),
    reason: text('reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('refunds_order_idx').on(t.orderId), index('refunds_status_idx').on(t.status)],
);

export type RefundRow = typeof refunds.$inferSelect;
