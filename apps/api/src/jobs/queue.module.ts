import { Global, Inject, Module } from '@nestjs/common';
import type { OnApplicationShutdown } from '@nestjs/common';
import { Queue } from 'bullmq';
import type { ConnectionOptions } from 'bullmq';

import { APP_CONFIG } from '../config/config';
import type { AppConfig } from '../config/config';

export interface ExpirePaymentJob {
  orderId: string;
}

export type PaymentsQueue = Queue<ExpirePaymentJob, unknown, 'expire'>;

export const PAYMENTS_QUEUE = Symbol('PaymentsQueue');
export const QUEUE_CONNECTION = Symbol('QueueConnection');
/** The Redis key prefix every queue and worker must share (config `QUEUE_PREFIX`). */
export const QUEUE_PREFIX = Symbol('QueuePrefix');
export const PAYMENTS_QUEUE_NAME = 'payments';

export type OrdersQueue = Queue<Record<string, never>, unknown, 'close-delivered'>;
export const ORDERS_QUEUE = Symbol('OrdersQueue');
export const ORDERS_QUEUE_NAME = 'orders';

export interface RefundJob {
  refundId?: string;
}
export type RefundsQueue = Queue<RefundJob, unknown, 'refund' | 'sweep'>;
export const REFUNDS_QUEUE = Symbol('RefundsQueue');
export const REFUNDS_QUEUE_NAME = 'refunds';

export interface NotificationJob {
  ids?: string[];
}
export type NotificationsQueue = Queue<NotificationJob, unknown, 'send' | 'sweep'>;
export const NOTIFICATIONS_QUEUE = Symbol('NotificationsQueue');
export const NOTIFICATIONS_QUEUE_NAME = 'notifications';

export type InventoryQueue = Queue<Record<string, never>, unknown, 'sweep-alerts'>;
export const INVENTORY_QUEUE = Symbol('InventoryQueue');
export const INVENTORY_QUEUE_NAME = 'inventory';

export interface CatalogueSyncJob {
  productId: string;
  /** Objects to copy into this stack's bucket (`copy-media`, target stacks). */
  files?: { key: string; url: string }[];
}
export type CatalogueSyncQueue = Queue<CatalogueSyncJob, unknown, 'publish' | 'copy-media'>;
export const CATALOGUE_SYNC_QUEUE = Symbol('CatalogueSyncQueue');
export const CATALOGUE_SYNC_QUEUE_NAME = 'catalogue-sync';

/** BullMQ opens its own connections (workers block on Redis), so it gets options, not our client. */
export function queueConnection(redisUrl: string): ConnectionOptions {
  const url = new URL(redisUrl);
  const db = Number.parseInt(url.pathname.replace('/', ''), 10);
  return {
    host: url.hostname,
    port: url.port ? Number.parseInt(url.port, 10) : 6379,
    ...(url.password ? { password: decodeURIComponent(url.password) } : {}),
    ...(url.username ? { username: decodeURIComponent(url.username) } : {}),
    ...(Number.isFinite(db) ? { db } : {}),
    ...(url.protocol === 'rediss:' ? { tls: {} } : {}),
    maxRetriesPerRequest: null,
  };
}

/**
 * Background jobs on Redis through BullMQ (docs/02). `payments` carries the `expire` jobs that
 * cancel orders nobody paid for; `orders` carries the nightly `close-delivered` job that closes
 * delivered orders whose return window has ended; `refunds` sends money back through the
 * gateway and sweeps for refunds still pending; `notifications` sends order updates with
 * retries; `inventory` runs the low-stock sweep (STK-10); `catalogue-sync` posts catalogue
 * changes from the source stack to the target (T6.4). Workers run inside the API process.
 */
@Global()
@Module({
  providers: [
    {
      provide: QUEUE_CONNECTION,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => queueConnection(config.redisUrl),
    },
    {
      provide: QUEUE_PREFIX,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => config.queuePrefix,
    },
    {
      provide: PAYMENTS_QUEUE,
      inject: [QUEUE_CONNECTION, QUEUE_PREFIX],
      useFactory: (connection: ConnectionOptions, prefix: string): PaymentsQueue =>
        new Queue(PAYMENTS_QUEUE_NAME, {
          connection,
          prefix,
          defaultJobOptions: {
            attempts: 5,
            backoff: { type: 'exponential', delay: 30_000 },
            removeOnComplete: 1000,
            removeOnFail: 5000,
          },
        }),
    },
    {
      provide: ORDERS_QUEUE,
      inject: [QUEUE_CONNECTION, QUEUE_PREFIX],
      useFactory: (connection: ConnectionOptions, prefix: string): OrdersQueue =>
        new Queue(ORDERS_QUEUE_NAME, {
          connection,
          prefix,
          defaultJobOptions: { attempts: 3, removeOnComplete: 100, removeOnFail: 500 },
        }),
    },
    {
      provide: REFUNDS_QUEUE,
      inject: [QUEUE_CONNECTION, QUEUE_PREFIX],
      useFactory: (connection: ConnectionOptions, prefix: string): RefundsQueue =>
        new Queue(REFUNDS_QUEUE_NAME, {
          connection,
          prefix,
          defaultJobOptions: {
            attempts: 5,
            backoff: { type: 'exponential', delay: 60_000 },
            removeOnComplete: 1000,
            removeOnFail: 5000,
          },
        }),
    },
    {
      provide: NOTIFICATIONS_QUEUE,
      inject: [QUEUE_CONNECTION, QUEUE_PREFIX],
      useFactory: (connection: ConnectionOptions, prefix: string): NotificationsQueue =>
        new Queue(NOTIFICATIONS_QUEUE_NAME, {
          connection,
          prefix,
          defaultJobOptions: {
            attempts: 6,
            backoff: { type: 'exponential', delay: 1000 },
            removeOnComplete: 1000,
            removeOnFail: 5000,
          },
        }),
    },
    {
      provide: INVENTORY_QUEUE,
      inject: [QUEUE_CONNECTION, QUEUE_PREFIX],
      useFactory: (connection: ConnectionOptions, prefix: string): InventoryQueue =>
        new Queue(INVENTORY_QUEUE_NAME, {
          connection,
          prefix,
          defaultJobOptions: { attempts: 3, removeOnComplete: 100, removeOnFail: 500 },
        }),
    },
    {
      provide: CATALOGUE_SYNC_QUEUE,
      inject: [QUEUE_CONNECTION, QUEUE_PREFIX],
      useFactory: (connection: ConnectionOptions, prefix: string): CatalogueSyncQueue =>
        new Queue(CATALOGUE_SYNC_QUEUE_NAME, {
          connection,
          prefix,
          defaultJobOptions: {
            attempts: 8,
            backoff: { type: 'exponential', delay: 5000 },
            removeOnComplete: 1000,
            removeOnFail: 5000,
          },
        }),
    },
  ],
  exports: [
    PAYMENTS_QUEUE,
    ORDERS_QUEUE,
    REFUNDS_QUEUE,
    NOTIFICATIONS_QUEUE,
    INVENTORY_QUEUE,
    CATALOGUE_SYNC_QUEUE,
    QUEUE_CONNECTION,
    QUEUE_PREFIX,
  ],
})
export class QueueModule implements OnApplicationShutdown {
  constructor(
    @Inject(PAYMENTS_QUEUE) private readonly payments: PaymentsQueue,
    @Inject(ORDERS_QUEUE) private readonly orders: OrdersQueue,
    @Inject(REFUNDS_QUEUE) private readonly refunds: RefundsQueue,
    @Inject(NOTIFICATIONS_QUEUE) private readonly notifications: NotificationsQueue,
    @Inject(INVENTORY_QUEUE) private readonly inventory: InventoryQueue,
    @Inject(CATALOGUE_SYNC_QUEUE) private readonly catalogueSync: CatalogueSyncQueue,
  ) {}

  async onApplicationShutdown(): Promise<void> {
    await Promise.all([
      this.payments.close(),
      this.orders.close(),
      this.refunds.close(),
      this.notifications.close(),
      this.inventory.close(),
      this.catalogueSync.close(),
    ]);
  }
}
