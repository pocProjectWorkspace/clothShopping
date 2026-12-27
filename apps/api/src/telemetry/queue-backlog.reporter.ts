import { Inject, Injectable } from '@nestjs/common';
import type { OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import type { Queue } from 'bullmq';

import {
  CATALOGUE_SYNC_QUEUE,
  INVENTORY_QUEUE,
  NOTIFICATIONS_QUEUE,
  ORDERS_QUEUE,
  PAYMENTS_QUEUE,
  REFUNDS_QUEUE,
} from '../jobs/queue.module';
import { MetricsService } from './metrics.service';

export const BACKLOG_EVERY_MS = 60_000;

/** Once a minute, the number of jobs waiting in each queue (docs/07 7.5: queue backlog alert). */
@Injectable()
export class QueueBacklogReporter implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly queues: Queue[];
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly metrics: MetricsService,
    @Inject(PAYMENTS_QUEUE) payments: Queue,
    @Inject(ORDERS_QUEUE) orders: Queue,
    @Inject(REFUNDS_QUEUE) refunds: Queue,
    @Inject(NOTIFICATIONS_QUEUE) notifications: Queue,
    @Inject(INVENTORY_QUEUE) inventory: Queue,
    @Inject(CATALOGUE_SYNC_QUEUE) catalogueSync: Queue,
  ) {
    this.queues = [payments, orders, refunds, notifications, inventory, catalogueSync];
  }

  async report(): Promise<void> {
    for (const queue of this.queues) {
      const counts = await queue.getJobCounts('waiting', 'delayed', 'failed');
      const backlog = (counts['waiting'] ?? 0) + (counts['delayed'] ?? 0);
      this.metrics.count(
        'queue_backlog',
        { queue: queue.name, failed: counts['failed'] ?? 0 },
        backlog,
      );
    }
  }

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => void this.report().catch(() => undefined), BACKLOG_EVERY_MS);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
  }
}
