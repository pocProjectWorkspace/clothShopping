import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { and, eq, notInArray } from 'drizzle-orm';

import { CatalogueEvents } from '../catalogue/catalogue.events';
import { headerValue, parseJsonBody, WebhookSignatureError } from '../common/webhook';
import type { WebhookRequest } from '../common/webhook';
import { APP_CONFIG } from '../config/config';
import type { AppConfig } from '../config/config';
import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import {
  catalogueSyncState,
  categories,
  productMarkets,
  productMedia,
  products,
  variants,
  webhookEvents,
} from '../db/schema';
import { uuidv7 } from '../db/uuid';
import { CATALOGUE_SYNC_QUEUE } from '../jobs/queue.module';
import type { CatalogueSyncQueue } from '../jobs/queue.module';
import { MEDIA_STORAGE } from '../media/media-storage';
import type { MediaStorage } from '../media/media-storage';
import {
  CatalogueSyncEnvelopeSchema,
  SYNC_SIGNATURE_HEADER,
  verifyCatalogueSync,
} from './catalogue-sync.protocol';
import type { CatalogueSyncEnvelope } from './catalogue-sync.protocol';

export const CATALOGUE_SYNC_PROVIDER = 'catalogue_sync';

export interface SyncOutcome {
  received: true;
  duplicate: boolean;
  applied: boolean;
}

/**
 * Builds envelopes on the source stack and applies them on the target (T6.4a). Prices, market
 * switches, stock, reviews and people never leave their stack: the envelope carries the shared
 * catalogue only, and applying one touches only those rows.
 */
@Injectable()
export class CatalogueSyncService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(MEDIA_STORAGE) private readonly storage: MediaStorage,
    @Inject(CATALOGUE_SYNC_QUEUE) private readonly queue: CatalogueSyncQueue,
    private readonly events: CatalogueEvents,
  ) {}

  private readonly log = new Logger(CatalogueSyncService.name);

  /** The shared catalogue for one product, or null when it no longer exists. */
  async envelope(productId: string): Promise<CatalogueSyncEnvelope | null> {
    const [product] = await this.db.select().from(products).where(eq(products.id, productId));
    if (!product) return null;
    const [category] = await this.db
      .select()
      .from(categories)
      .where(eq(categories.id, product.categoryId));
    if (!category) return null;
    const [media, variantRows] = await Promise.all([
      this.db
        .select()
        .from(productMedia)
        .where(eq(productMedia.productId, productId))
        .orderBy(productMedia.position),
      this.db
        .select()
        .from(variants)
        .where(eq(variants.productId, productId))
        .orderBy(variants.position, variants.createdAt),
    ]);
    return {
      version: 1,
      eventId: uuidv7(),
      emittedAt: new Date().toISOString(),
      source: this.config.marketDefault,
      category: {
        id: category.id,
        parentId: category.parentId,
        slug: category.slug,
        name: category.name,
        attributeSet: category.attributeSet,
        sizes: category.sizes,
        sizeChart: category.sizeChart ?? null,
        image: category.image,
        hsnCode: category.hsnCode,
        position: category.position,
      },
      product: {
        id: product.id,
        categoryId: product.categoryId,
        slug: product.slug,
        title: product.title,
        description: product.description,
        attributes: product.attributes,
        status: product.status,
        createdAt: product.createdAt.toISOString(),
        updatedAt: product.updatedAt.toISOString(),
      },
      media: media.map((m) => ({
        id: m.id,
        s3Key: m.s3Key,
        kind: m.kind,
        position: m.position,
        alt: m.alt,
        width: m.width,
        height: m.height,
        sources: m.sources,
        // Demo assets use site-relative keys served by the web app; they have no object to copy.
        files: [m.s3Key, ...m.sources.map((s) => s.key)]
          .filter((key) => !key.startsWith('/'))
          .map((key) => ({ key, url: this.storage.publicUrl(key) })),
      })),
      variants: variantRows.map((v) => ({
        id: v.id,
        sku: v.sku,
        size: v.size,
        colour: v.colour,
        weightG: v.weightG,
        barcode: v.barcode,
        active: v.active,
        position: v.position,
        createdAt: v.createdAt.toISOString(),
        updatedAt: v.updatedAt.toISOString(),
      })),
    };
  }

  /** Verifies, stores and applies one posted envelope on the target stack. */
  async receive(request: WebhookRequest): Promise<SyncOutcome> {
    const { role, secret } = this.config.catalogueSync;
    if (role !== 'target' || !secret) throw new NotFoundException();
    const raw = request.rawBody.toString('utf8');
    if (!verifyCatalogueSync(secret, raw, headerValue(request.headers, SYNC_SIGNATURE_HEADER))) {
      throw new UnauthorizedException('Signature did not verify');
    }
    let body: unknown;
    try {
      body = parseJsonBody(request.rawBody);
    } catch (err) {
      if (err instanceof WebhookSignatureError) throw new BadRequestException(err.message);
      throw err;
    }
    const parsed = CatalogueSyncEnvelopeSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ message: 'Validation failed', issues: parsed.error.issues });
    }
    const envelope = parsed.data;

    const stored = await this.db
      .insert(webhookEvents)
      .values({ provider: CATALOGUE_SYNC_PROVIDER, eventId: envelope.eventId, payload: envelope })
      .onConflictDoNothing()
      .returning({ id: webhookEvents.id });
    if (stored.length === 0) return { received: true, duplicate: true, applied: false };

    const applied = await this.apply(envelope);
    await this.db
      .update(webhookEvents)
      .set({ processedAt: new Date() })
      .where(eq(webhookEvents.id, stored[0]!.id));
    return { received: true, duplicate: false, applied };
  }

  /**
   * Upserts the shared rows in one transaction. Variants that left the envelope are switched off
   * (orders may point at them); media rows that left it are removed. The local market gets a
   * switched-off row so staff here decide when to sell and at what price. An envelope older than
   * the last one applied is ignored.
   */
  async apply(envelope: CatalogueSyncEnvelope): Promise<boolean> {
    const productId = envelope.product.id;
    const emittedAt = new Date(envelope.emittedAt);
    const applied = await this.db.transaction(async (tx) => {
      const [state] = await tx
        .select()
        .from(catalogueSyncState)
        .where(eq(catalogueSyncState.productId, productId))
        .for('update');
      if (state && state.emittedAt.getTime() >= emittedAt.getTime()) return false;

      const { id: categoryId, ...categoryFields } = envelope.category;
      await tx
        .insert(categories)
        .values({ id: categoryId, ...categoryFields })
        .onConflictDoUpdate({
          target: categories.id,
          set: { ...categoryFields, updatedAt: new Date() },
        });

      const { id: _productId, createdAt, updatedAt, ...productFields } = envelope.product;
      await tx
        .insert(products)
        .values({
          id: productId,
          ...productFields,
          createdAt: new Date(createdAt),
          updatedAt: new Date(updatedAt),
        })
        .onConflictDoUpdate({
          target: products.id,
          set: { ...productFields, updatedAt: new Date(updatedAt) },
        });

      const mediaIds = envelope.media.map((m) => m.id);
      await tx
        .delete(productMedia)
        .where(
          mediaIds.length
            ? and(eq(productMedia.productId, productId), notInArray(productMedia.id, mediaIds))
            : eq(productMedia.productId, productId),
        );
      for (const { id, files: _files, ...fields } of envelope.media) {
        await tx
          .insert(productMedia)
          .values({ id, productId, ...fields })
          .onConflictDoUpdate({ target: productMedia.id, set: fields });
      }

      const variantIds = envelope.variants.map((v) => v.id);
      await tx
        .update(variants)
        .set({ active: false, updatedAt: new Date() })
        .where(
          variantIds.length
            ? and(eq(variants.productId, productId), notInArray(variants.id, variantIds))
            : eq(variants.productId, productId),
        );
      for (const { id, createdAt: vCreated, updatedAt: vUpdated, ...fields } of envelope.variants) {
        await tx
          .insert(variants)
          .values({
            id,
            productId,
            ...fields,
            createdAt: new Date(vCreated),
            updatedAt: new Date(vUpdated),
          })
          .onConflictDoUpdate({
            target: variants.id,
            set: { ...fields, updatedAt: new Date(vUpdated) },
          });
      }

      await tx
        .insert(productMarkets)
        .values({ productId, market: this.config.marketDefault, active: false })
        .onConflictDoNothing();

      await tx
        .insert(catalogueSyncState)
        .values({ productId, eventId: envelope.eventId, emittedAt, appliedAt: new Date() })
        .onConflictDoUpdate({
          target: catalogueSyncState.productId,
          set: { eventId: envelope.eventId, emittedAt, appliedAt: new Date() },
        });
      return true;
    });
    if (applied) {
      await this.events.productChanged(productId);
      // Image objects live in the source bucket; copy the ones this stack lacks (T6.4b).
      const files = envelope.media.flatMap((m) => m.files);
      if (files.length) await this.queue.add('copy-media', { productId, files });
    }
    return applied;
  }

  /**
   * Fetches each object this stack does not have yet from the source CDN and stores it. Only the
   * configured origin is ever fetched, without following redirects: a leaked sync secret must
   * not turn this stack into a proxy for addresses inside its network.
   */
  async copyMedia(files: { key: string; url: string }[]): Promise<number> {
    const origin = this.config.catalogueSync.mediaOrigin;
    if (!origin) return 0;
    let copied = 0;
    for (const { key, url } of files) {
      if (!key || key.startsWith('/') || key.includes('..')) continue;
      let target: URL;
      try {
        target = new URL(url);
      } catch {
        continue;
      }
      if (target.origin !== origin) {
        this.log.warn(`Skipped ${key}: not on the source media origin`);
        continue;
      }
      if (await this.storage.exists(key)) continue;
      const res = await fetch(target, { redirect: 'error' });
      if (!res.ok) throw new Error(`media source answered ${res.status} for ${key}`);
      const contentType = res.headers.get('content-type')?.split(';')[0]?.trim() ?? '';
      if (!contentType.startsWith('image/')) {
        this.log.warn(`Skipped ${key}: not an image (${contentType || 'no content type'})`);
        continue;
      }
      await this.storage.put(key, Buffer.from(await res.arrayBuffer()), contentType);
      copied++;
    }
    return copied;
  }
}
