import { index, integer, jsonb, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { users } from './identity';
import { orders } from './orders';

export const NOTIFICATION_CHANNELS = ['sms', 'whatsapp', 'email', 'push'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];
export const notificationChannel = pgEnum('notification_channel', NOTIFICATION_CHANNELS);

export const NOTIFICATION_STATUSES = ['queued', 'sent', 'failed', 'skipped'] as const;
export type NotificationStatus = (typeof NOTIFICATION_STATUSES)[number];
export const notificationStatus = pgEnum('notification_status', NOTIFICATION_STATUSES);

/** The values a template is rendered with. Never a phone number, address or token. */
export type NotificationPayload = Record<string, string | number>;

/**
 * One message to one shopper on one channel (ORD-3). The destination (phone, email, device)
 * is read from the user at send time and never stored here, so this table holds no personal
 * data beyond the order number.
 */
export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    orderId: uuid('order_id').references(() => orders.id),
    channel: notificationChannel('channel').notNull(),
    /** Message key prefix in the `en` message file, e.g. `notify.shipped`. */
    template: text('template').notNull(),
    payload: jsonb('payload').$type<NotificationPayload>().notNull(),
    status: notificationStatus('status').notNull().default('queued'),
    attempts: integer('attempts').notNull().default(0),
    /** The last provider error, trimmed; never the message body or destination. */
    lastError: text('last_error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    sentAt: timestamp('sent_at', { withTimezone: true }),
  },
  (t) => [
    index('notifications_status_idx').on(t.status, t.createdAt),
    index('notifications_user_idx').on(t.userId, t.createdAt),
    index('notifications_order_idx').on(t.orderId),
  ],
);
export type NotificationRow = typeof notifications.$inferSelect;
