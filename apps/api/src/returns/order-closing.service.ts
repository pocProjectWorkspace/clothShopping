import { Inject, Injectable, Logger } from '@nestjs/common';
import type { OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { Worker } from 'bullmq';
import type { ConnectionOptions } from 'bullmq';
import { and, eq, isNotNull, lt, sql } from 'drizzle-orm';

import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { markets, orders, shipments } from '../db/schema';
import {
  ORDERS_QUEUE,
  ORDERS_QUEUE_NAME,
  QUEUE_CONNECTION,
  QUEUE_PREFIX,
} from '../jobs/queue.module';
import type { OrdersQueue } from '../jobs/queue.module';
import { OrdersService } from '../orders/orders.service';
import { returnableUntil } from './return-rules';

export const CLOSE_DELIVERED_JOB = 'close-delivered';
/** 21:00 UTC is 02:30 in India and 01:00 in the UAE: after the day's last return request. */
export const CLOSE_DELIVERED_CRON = '0 21 * * *';

/** Closes delivered orders once their return window has ended (docs/03: delivered → closed). */
@Injectable()
export class OrderClosingService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger(OrderClosingService.name);
  private worker: Worker | undefined;

  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    @Inject(ORDERS_QUEUE) private readonly queue: OrdersQueue,
    @Inject(QUEUE_CONNECTION) private readonly connection: ConnectionOptions,
    @Inject(QUEUE_PREFIX) private readonly prefix: string,
    private readonly orders: OrdersService,
  ) {}

  /** Returns how many orders were closed. Safe to run as often as you like. */
  async closeExpired(now: Date = new Date()): Promise<number> {
    // Candidates: delivered orders whose delivery scan is older than the window; the exact
    // end-of-day rule is applied in code so it matches what the shopper was shown.
    const candidates = await this.db
      .select({
        id: orders.id,
        deliveredAt: shipments.deliveredAt,
        windowDays: markets.returnWindowDays,
      })
      .from(orders)
      .innerJoin(shipments, and(eq(shipments.orderId, orders.id), eq(shipments.kind, 'forward')))
      .innerJoin(markets, eq(markets.code, orders.market))
      .where(
        and(
          eq(orders.status, 'delivered'),
          isNotNull(shipments.deliveredAt),
          lt(
            sql`${shipments.deliveredAt} + make_interval(days => ${markets.returnWindowDays})`,
            now,
          ),
        ),
      );
    let closed = 0;
    for (const c of candidates) {
      if (now <= returnableUntil(c.deliveredAt!, c.windowDays)) continue;
      try {
        await this.orders.transition(c.id, {
          to: 'closed',
          actorId: null,
          reason: 'return window ended',
        });
        closed += 1;
      } catch (err) {
        // Someone requested a return in the meantime; the next run sees the new status.
        this.log.warn({ orderId: c.id, err }, 'could not close delivered order');
      }
    }
    return closed;
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      CLOSE_DELIVERED_JOB,
      { pattern: CLOSE_DELIVERED_CRON },
      { name: CLOSE_DELIVERED_JOB },
    );
    this.worker = new Worker(
      ORDERS_QUEUE_NAME,
      async () => {
        const closed = await this.closeExpired();
        this.log.log({ closed }, 'closed delivered orders past their return window');
      },
      { connection: this.connection, prefix: this.prefix, concurrency: 1 },
    );
    this.worker.on('error', (err) => this.log.error({ err }, 'orders worker error'));
  }

  async onApplicationShutdown(): Promise<void> {
    await this.worker?.close();
  }
}
