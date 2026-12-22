import { Inject, Injectable, Logger } from '@nestjs/common';
import type { OnApplicationBootstrap, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { Worker } from 'bullmq';
import type { ConnectionOptions, Job } from 'bullmq';
import { and, desc, eq, inArray, lt } from 'drizzle-orm';

import { APP_CONFIG } from '../config/config';
import type { AppConfig } from '../config/config';
import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { markets, notifications, orders, shipments, users } from '../db/schema';
import type {
  NotificationChannel,
  NotificationPayload,
  NotificationRow,
  OrderRow,
  OrderStatus,
} from '../db/schema';
import {
  NOTIFICATIONS_QUEUE,
  NOTIFICATIONS_QUEUE_NAME,
  QUEUE_CONNECTION,
  QUEUE_PREFIX,
} from '../jobs/queue.module';
import type { NotificationJob, NotificationsQueue } from '../jobs/queue.module';
import { OrdersService } from '../orders/orders.service';
import type { Tx } from '../orders/orders.service';
import { SMS_PROVIDERS } from '../sms/sms.provider';
import type { SmsProviders } from '../sms/sms.provider';
import { EMAIL_PROVIDERS, PUSH_PROVIDERS, WHATSAPP_PROVIDERS } from './channels';
import type { ChannelProviders, EmailProvider, PushProvider, WhatsAppProvider } from './channels';
import { renderNotification, templateFor } from './templates';

/** After this many failed sends a notification is given up as `failed`. */
export const MAX_SEND_ATTEMPTS = 5;
/** The sweep re-queues anything still `queued` after this long (a lost job, a restart). */
export const SWEEP_EVERY_MS = 2 * 60 * 1000;
const SWEEP_OLDER_THAN_MS = 60 * 1000;

/**
 * Order updates to the shopper (ORD-3, T4.5). Every order transition inserts one `notifications`
 * row per channel the shopper can be reached on, in the same transaction as the order event;
 * a BullMQ job then renders the English template and sends through the channel's provider,
 * retrying with backoff. Destinations are read from the user at send time and never stored.
 */
@Injectable()
export class NotificationsService
  implements OnModuleInit, OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly log = new Logger(NotificationsService.name);
  private worker: Worker<NotificationJob> | undefined;

  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(NOTIFICATIONS_QUEUE) private readonly queue: NotificationsQueue,
    @Inject(QUEUE_CONNECTION) private readonly connection: ConnectionOptions,
    @Inject(QUEUE_PREFIX) private readonly prefix: string,
    @Inject(SMS_PROVIDERS) private readonly sms: SmsProviders,
    @Inject(WHATSAPP_PROVIDERS) private readonly whatsapp: ChannelProviders<WhatsAppProvider>,
    @Inject(EMAIL_PROVIDERS) private readonly email: ChannelProviders<EmailProvider>,
    @Inject(PUSH_PROVIDERS) private readonly push: ChannelProviders<PushProvider>,
    private readonly orders: OrdersService,
  ) {}

  onModuleInit(): void {
    this.orders.onTransition(({ tx, order, to }) => this.onOrderTransition(tx, order, to));
  }

  /** Writes the rows for one status change; the job is queued after the caller commits. */
  async onOrderTransition(tx: Tx, order: OrderRow, to: OrderStatus): Promise<void> {
    const template = templateFor(to);
    if (!template) return;
    const [user] = await tx
      .select({ phone: users.phone, email: users.email })
      .from(users)
      .where(eq(users.id, order.userId))
      .limit(1);
    if (!user) return;
    const payload = await this.payloadFor(tx, order, to);
    const channels: NotificationChannel[] = ['push'];
    if (user.phone) channels.push('sms', 'whatsapp');
    if (user.email) channels.push('email');
    const rows = await tx
      .insert(notifications)
      .values(
        channels.map((channel) => ({
          userId: order.userId,
          orderId: order.id,
          channel,
          template,
          payload,
        })),
      )
      .returning({ id: notifications.id });
    const ids = rows.map((r) => r.id);
    // The transaction has not committed yet: give it a moment, and let retries cover the rest.
    this.queue
      .add('send', { ids }, { delay: 500 })
      .catch((err) => this.log.warn({ err }, 'could not queue notifications; the sweep will'));
  }

  /** Sends one row. Returns the resulting status. */
  async send(id: string): Promise<NotificationRow['status']> {
    const [row] = await this.db
      .select({ n: notifications, phone: users.phone, email: users.email, market: orders.market })
      .from(notifications)
      .innerJoin(users, eq(users.id, notifications.userId))
      .innerJoin(orders, eq(orders.id, notifications.orderId))
      .where(eq(notifications.id, id))
      .limit(1);
    if (!row || row.n.status !== 'queued') return row?.n.status ?? 'skipped';
    const message = renderNotification(row.n.template, row.n.payload);
    const market = row.market;
    try {
      let reached = 1;
      switch (row.n.channel) {
        case 'sms':
          if (!row.phone) reached = 0;
          else await this.sms.for(market).send({ to: row.phone, body: message.body, market });
          break;
        case 'whatsapp':
          if (!row.phone) reached = 0;
          else await this.whatsapp.for(market).send({ to: row.phone, body: message.body, market });
          break;
        case 'email':
          if (!row.email) reached = 0;
          else
            await this.email
              .for(market)
              .send({ to: row.email, subject: message.title, text: message.body, market });
          break;
        case 'push':
          reached = await this.push.for(market).send({
            userId: row.n.userId,
            title: message.title,
            body: message.body,
            data: { orderId: row.n.orderId ?? '' },
            market,
          });
          break;
      }
      const status = reached > 0 ? 'sent' : 'skipped';
      await this.db
        .update(notifications)
        .set({ status, attempts: row.n.attempts + 1, sentAt: reached > 0 ? new Date() : null })
        .where(eq(notifications.id, id));
      return status;
    } catch (err) {
      const attempts = row.n.attempts + 1;
      const status = attempts >= MAX_SEND_ATTEMPTS ? 'failed' : 'queued';
      await this.db
        .update(notifications)
        .set({ status, attempts, lastError: String((err as Error).message ?? err).slice(0, 200) })
        .where(eq(notifications.id, id));
      this.log.warn({ id, channel: row.n.channel, attempts, status }, 'notification send failed');
      if (status === 'failed') return status;
      throw err; // BullMQ retries with backoff
    }
  }

  /** Re-queues rows still `queued` after a minute: lost jobs, or an API restart mid-send. */
  async sweep(now: Date = new Date()): Promise<number> {
    const stale = await this.db
      .select({ id: notifications.id })
      .from(notifications)
      .where(
        and(
          eq(notifications.status, 'queued'),
          lt(notifications.createdAt, new Date(now.getTime() - SWEEP_OLDER_THAN_MS)),
        ),
      )
      .limit(200);
    if (stale.length > 0) await this.queue.add('send', { ids: stale.map((s) => s.id) });
    return stale.length;
  }

  /** What was sent about an order, newest first. */
  async forOrder(orderId: string): Promise<NotificationRow[]> {
    return this.db
      .select()
      .from(notifications)
      .where(eq(notifications.orderId, orderId))
      .orderBy(desc(notifications.createdAt));
  }

  private async payloadFor(tx: Tx, order: OrderRow, to: OrderStatus): Promise<NotificationPayload> {
    const payload: NotificationPayload = {
      orderNumber: order.number,
      amount: order.total,
      currency: order.currency.trim(),
      link: `${this.config.notifications.webUrl}/orders/${order.id}`,
    };
    if (to === 'packed' || to === 'shipped') {
      const [parcel] = await tx
        .select({ courier: shipments.courier, awb: shipments.awb })
        .from(shipments)
        .where(and(eq(shipments.orderId, order.id), eq(shipments.kind, 'forward')))
        .orderBy(desc(shipments.createdAt))
        .limit(1);
      payload['courier'] = parcel?.courier ?? 'our courier';
      payload['awb'] = parcel?.awb ?? '';
    }
    if (to === 'delivered') {
      const [market] = await tx
        .select({ days: markets.returnWindowDays })
        .from(markets)
        .where(eq(markets.code, order.market))
        .limit(1);
      payload['returnDays'] = market?.days ?? 0;
    }
    return payload;
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler('sweep', { every: SWEEP_EVERY_MS }, { name: 'sweep' });
    this.worker = new Worker<NotificationJob>(
      NOTIFICATIONS_QUEUE_NAME,
      async (job: Job<NotificationJob>) => {
        if (job.name === 'sweep') {
          const n = await this.sweep();
          if (n > 0) this.log.log({ requeued: n }, 'notification sweep');
          return;
        }
        const ids = job.data.ids ?? [];
        if (ids.length === 0) return;
        // Only rows that still exist and are still queued; a rolled-back order leaves none.
        const pending = await this.db
          .select({ id: notifications.id })
          .from(notifications)
          .where(and(inArray(notifications.id, ids), eq(notifications.status, 'queued')));
        if (pending.length === 0 && job.attemptsMade === 0 && job.opts.delay) {
          // Rows not visible yet: the writer's transaction may still be open. Retry.
          throw new Error('notifications not committed yet');
        }
        let failed: unknown;
        for (const { id } of pending) {
          try {
            await this.send(id);
          } catch (err) {
            failed = err;
          }
        }
        if (failed) throw failed;
      },
      { connection: this.connection, prefix: this.prefix, concurrency: 4 },
    );
    this.worker.on('error', (err) => this.log.error({ err }, 'notifications worker error'));
  }

  async onApplicationShutdown(): Promise<void> {
    await this.worker?.close();
  }
}
