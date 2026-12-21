import { index, jsonb, pgEnum, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { bigint } from 'drizzle-orm/pg-core';

import { orders } from './orders';

export const PAYMENT_PROVIDERS_DB = ['razorpay', 'uae_gateway', 'fake', 'cod'] as const;
export type PaymentProviderName = (typeof PAYMENT_PROVIDERS_DB)[number];
export const paymentProvider = pgEnum('payment_provider', PAYMENT_PROVIDERS_DB);

export const PAYMENT_STATUSES = ['created', 'authorized', 'captured', 'failed'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
export const paymentStatus = pgEnum('payment_status', PAYMENT_STATUSES);

/** One attempt at the gateway per order (CHK-2). Amount in minor units of `currency`. */
export const payments = pgTable(
  'payments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    provider: paymentProvider('provider').notNull(),
    providerOrderId: text('provider_order_id'),
    providerPaymentId: text('provider_payment_id'),
    method: text('method'),
    amount: bigint('amount', { mode: 'number' }).notNull(),
    currency: text('currency').notNull(),
    status: paymentStatus('status').notNull().default('created'),
    /** The gateway's last event for this payment, kept for support and reconciliation. */
    raw: jsonb('raw'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('payments_order_idx').on(t.orderId),
    unique('payments_provider_order_key').on(t.provider, t.providerOrderId),
  ],
);

/** Every webhook is stored before it is acted on, so a replay is seen and ignored. */
export const webhookEvents = pgTable(
  'webhook_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    provider: text('provider').notNull(),
    eventId: text('event_id').notNull(),
    payload: jsonb('payload').notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
  },
  (t) => [unique('webhook_events_provider_event_key').on(t.provider, t.eventId)],
);

export type PaymentRow = typeof payments.$inferSelect;
export type WebhookEventRow = typeof webhookEvents.$inferSelect;
