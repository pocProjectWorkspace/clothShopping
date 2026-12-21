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
export const PAYMENTS_QUEUE_NAME = 'payments';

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
 * Background jobs on Redis through BullMQ (docs/02). One queue so far: `payments`, whose
 * `expire` jobs cancel orders nobody paid for. Workers run inside the API process.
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
      provide: PAYMENTS_QUEUE,
      inject: [QUEUE_CONNECTION],
      useFactory: (connection: ConnectionOptions): PaymentsQueue =>
        new Queue(PAYMENTS_QUEUE_NAME, {
          connection,
          defaultJobOptions: {
            attempts: 5,
            backoff: { type: 'exponential', delay: 30_000 },
            removeOnComplete: 1000,
            removeOnFail: 5000,
          },
        }),
    },
  ],
  exports: [PAYMENTS_QUEUE, QUEUE_CONNECTION],
})
export class QueueModule implements OnApplicationShutdown {
  constructor(@Inject(PAYMENTS_QUEUE) private readonly payments: PaymentsQueue) {}

  async onApplicationShutdown(): Promise<void> {
    await this.payments.close();
  }
}
