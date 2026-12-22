import { Inject, Injectable, Logger } from '@nestjs/common';
import type { OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { Worker } from 'bullmq';
import type { ConnectionOptions, Job } from 'bullmq';

import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { InventoryService } from '../inventory/inventory.service';
import {
  PAYMENTS_QUEUE,
  PAYMENTS_QUEUE_NAME,
  QUEUE_CONNECTION,
  QUEUE_PREFIX,
} from '../jobs/queue.module';
import type { ExpirePaymentJob, PaymentsQueue } from '../jobs/queue.module';
import { OrdersService } from '../orders/orders.service';

/** One job per order, so a retried checkout request cannot queue two. */
export const expireJobId = (orderId: string) => `expire-${orderId}`;

export type ExpireOutcome = 'cancelled' | 'skipped';

/**
 * The 30-minute clock on unpaid online orders (STK-3, docs/03). Checkout queues one delayed
 * job per order; when it runs, an order still in pending_payment is cancelled and its stock
 * released in one transaction. Anything else (paid, already cancelled, unknown) is left alone.
 */
@Injectable()
export class PaymentTimeoutService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger(PaymentTimeoutService.name);
  private worker: Worker<ExpirePaymentJob> | null = null;

  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    @Inject(PAYMENTS_QUEUE) private readonly queue: PaymentsQueue,
    @Inject(QUEUE_CONNECTION) private readonly connection: ConnectionOptions,
    @Inject(QUEUE_PREFIX) private readonly prefix: string,
    private readonly orders: OrdersService,
    private readonly inventory: InventoryService,
  ) {}

  async schedule(orderId: string, delayMs: number): Promise<void> {
    await this.queue.add('expire', { orderId }, { jobId: expireJobId(orderId), delay: delayMs });
  }

  async expire(orderId: string): Promise<ExpireOutcome> {
    return this.db.transaction(async (tx) => {
      const order = await this.orders.findById(orderId, tx);
      if (!order || order.status !== 'pending_payment') return 'skipped';
      await this.orders.transition(
        orderId,
        { to: 'cancelled', actorId: null, reason: 'payment timeout' },
        tx,
      );
      await this.inventory.release(tx, { orderId, actorId: null, reason: 'payment timeout' });
      return 'cancelled';
    });
  }

  onApplicationBootstrap(): void {
    this.worker = new Worker<ExpirePaymentJob>(
      PAYMENTS_QUEUE_NAME,
      async (job: Job<ExpirePaymentJob>) => {
        const outcome = await this.expire(job.data.orderId);
        this.log.log({ orderId: job.data.orderId, outcome }, 'payment timeout job');
      },
      { connection: this.connection, prefix: this.prefix, concurrency: 5 },
    );
    this.worker.on('error', (err) => this.log.error({ err }, 'payments worker error'));
    this.worker.on('failed', (job, err) =>
      this.log.error({ jobId: job?.id, err }, 'payment timeout job failed'),
    );
  }

  async onApplicationShutdown(): Promise<void> {
    await this.worker?.close();
  }
}
