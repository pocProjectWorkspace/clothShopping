import { Inject, Injectable, Logger } from '@nestjs/common';
import type { OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { Worker } from 'bullmq';
import type { ConnectionOptions, Job } from 'bullmq';

import { CatalogueEvents } from '../catalogue/catalogue.events';
import { APP_CONFIG } from '../config/config';
import type { AppConfig } from '../config/config';
import {
  CATALOGUE_SYNC_QUEUE,
  CATALOGUE_SYNC_QUEUE_NAME,
  QUEUE_CONNECTION,
  QUEUE_PREFIX,
} from '../jobs/queue.module';
import type { CatalogueSyncJob, CatalogueSyncQueue } from '../jobs/queue.module';
import { signCatalogueSync, SYNC_SIGNATURE_HEADER } from './catalogue-sync.protocol';
import { CatalogueSyncService } from './catalogue-sync.service';

/**
 * On the source stack, every catalogue event becomes a `publish` job that posts the product's
 * envelope to the target. A target that is down or answers an error makes the job retry with
 * backoff; a later event for the same product supersedes it on arrival (T6.4a). On the target,
 * the same worker runs the `copy-media` jobs that fetch image objects into the local bucket
 * (T6.4b). A stack with the role `off` runs neither.
 */
@Injectable()
export class CatalogueSyncPublisher implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger(CatalogueSyncPublisher.name);
  private worker: Worker<CatalogueSyncJob> | undefined;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CATALOGUE_SYNC_QUEUE) private readonly queue: CatalogueSyncQueue,
    @Inject(QUEUE_CONNECTION) private readonly connection: ConnectionOptions,
    @Inject(QUEUE_PREFIX) private readonly prefix: string,
    private readonly sync: CatalogueSyncService,
    events: CatalogueEvents,
  ) {
    if (this.config.catalogueSync.role === 'source') {
      events.onProductChanged(async (productId) => {
        await this.queue.add('publish', { productId });
      });
    }
  }

  onApplicationBootstrap(): void {
    const role = this.config.catalogueSync.role;
    if (role === 'off') return;
    this.worker = new Worker<CatalogueSyncJob>(
      CATALOGUE_SYNC_QUEUE_NAME,
      async (job: Job<CatalogueSyncJob>) => {
        if (job.name === 'publish' && role === 'source') {
          await this.publish(job.data.productId);
        } else if (job.name === 'copy-media' && role === 'target') {
          await this.sync.copyMedia(job.data.files ?? []);
        }
      },
      { connection: this.connection, prefix: this.prefix, concurrency: 2 },
    );
    this.worker.on('error', (err) => this.log.error({ err }, 'catalogue sync worker error'));
  }

  /** Posts the product's current envelope; a product that no longer exists has nothing to send. */
  async publish(productId: string): Promise<void> {
    const { secret, targetUrl } = this.config.catalogueSync;
    if (!secret || !targetUrl) return;
    const envelope = await this.sync.envelope(productId);
    if (!envelope) return;
    const raw = JSON.stringify(envelope);
    const res = await fetch(`${targetUrl}/v1/sync/catalogue`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        [SYNC_SIGNATURE_HEADER]: signCatalogueSync(secret, raw),
      },
      body: raw,
    });
    if (!res.ok) throw new Error(`catalogue sync target answered ${res.status}`);
  }

  async onApplicationShutdown(): Promise<void> {
    await this.worker?.close();
  }
}
