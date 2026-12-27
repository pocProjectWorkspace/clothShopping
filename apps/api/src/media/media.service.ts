import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { MediaItem, MediaSource } from '@kapda/catalog';
import { and, eq, sql } from 'drizzle-orm';
import sharp from 'sharp';

import { CatalogueEvents } from '../catalogue/catalogue.events';
import { APP_CONFIG } from '../config/config';
import type { AppConfig } from '../config/config';
import { assertCatalogueEditable } from '../sync/catalogue-managed';
import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { productMedia, products } from '../db/schema';
import { uuidv7 } from '../db/uuid';
import {
  DERIVATIVE_FORMATS,
  DERIVATIVE_WIDTHS,
  MAX_UPLOAD_BYTES,
  UPLOAD_CONTENT_TYPES,
  derivativeKey,
  isSafeKey,
  uploadKeyFor,
} from './media-keys';
import { MEDIA_STORAGE } from './media-storage';
import type { MediaStorage, PresignedUpload } from './media-storage';

const UPLOAD_URL_TTL_SECONDS = 15 * 60;

export interface StoredSource {
  format: 'avif' | 'webp';
  width: number;
  key: string;
}

export interface AttachedMedia extends MediaItem {
  id: string;
  position: number;
  width: number;
  height: number;
}

/** Uploads go straight to storage through a presigned URL; attaching resizes into AVIF and WebP. */
@Injectable()
export class MediaService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    @Inject(MEDIA_STORAGE) private readonly storage: MediaStorage,
    private readonly events: CatalogueEvents,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async presignUpload(input: {
    filename: string;
    contentType: string;
    sizeBytes: number;
  }): Promise<PresignedUpload & { key: string }> {
    if (!(input.contentType in UPLOAD_CONTENT_TYPES)) {
      throw validation('contentType', 'Upload a JPEG, PNG or WebP image');
    }
    if (input.sizeBytes > MAX_UPLOAD_BYTES)
      throw validation('sizeBytes', 'Images must be 10 MB or smaller');
    const key = uploadKeyFor(input.filename, input.contentType);
    const signed = await this.storage.presignUpload(key, input.contentType, UPLOAD_URL_TTL_SECONDS);
    return { key, ...signed };
  }

  /** Reads the uploaded original, writes six derivatives and records the media row. */
  async attachToProduct(productId: string, key: string, alt: string): Promise<AttachedMedia> {
    assertCatalogueEditable(this.config);
    if (!isSafeKey(key) || !key.startsWith('uploads/'))
      throw validation('key', 'Not an upload key');
    const [product] = await this.db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.id, productId))
      .limit(1);
    if (!product) throw new NotFoundException('Product not found');
    const original = await this.storage.get(key);
    if (!original) throw new NotFoundException('Upload not found');

    const image = sharp(original.body, { failOn: 'error' }).rotate();
    const meta = await image.metadata();
    if (!meta.width || !meta.height) throw validation('key', 'Not a readable image');

    const mediaId = uuidv7();
    const sources: StoredSource[] = [];
    for (const width of DERIVATIVE_WIDTHS) {
      const resized = image.clone().resize({ width, withoutEnlargement: true });
      for (const format of DERIVATIVE_FORMATS) {
        const buffer =
          format === 'avif'
            ? await resized.clone().avif({ quality: 55 }).toBuffer()
            : await resized.clone().webp({ quality: 80 }).toBuffer();
        const derived = derivativeKey(productId, mediaId, width, format);
        await this.storage.put(derived, buffer, `image/${format}`);
        sources.push({ format, width, key: derived });
      }
    }

    const [{ next }] = (await this.db
      .select({ next: sql<number>`coalesce(max(${productMedia.position}), -1) + 1` })
      .from(productMedia)
      .where(eq(productMedia.productId, productId))) as [{ next: number }];
    const [row] = await this.db
      .insert(productMedia)
      .values({
        id: mediaId,
        productId,
        s3Key: key,
        kind: 'image',
        position: Number(next),
        alt,
        width: meta.width,
        height: meta.height,
        sources,
      })
      .returning();
    await this.events.productChanged(productId);
    return {
      id: row!.id,
      position: row!.position,
      width: meta.width,
      height: meta.height,
      ...this.toMediaItem({ s3Key: key, alt, sources }),
    };
  }

  async removeFromProduct(productId: string, mediaId: string): Promise<void> {
    assertCatalogueEditable(this.config);
    const deleted = await this.db
      .delete(productMedia)
      .where(and(eq(productMedia.id, mediaId), eq(productMedia.productId, productId)))
      .returning({ id: productMedia.id });
    if (deleted.length === 0) throw new NotFoundException('Media not found');
    await this.events.productChanged(productId);
  }

  /** Public URLs for a stored media row. Demo assets (site-relative keys) pass through untouched. */
  toMediaItem(row: { s3Key: string; alt: string; sources: StoredSource[] | null }): MediaItem {
    const sources: MediaSource[] = (row.sources ?? []).map((s) => ({
      format: s.format,
      width: s.width,
      src: this.storage.publicUrl(s.key),
    }));
    const main = sources.find((s) => s.format === 'webp' && s.width === 1080) ?? sources.at(-1);
    const src = main
      ? main.src
      : row.s3Key.startsWith('/')
        ? row.s3Key
        : this.storage.publicUrl(row.s3Key);
    return sources.length > 0 ? { src, alt: row.alt, sources } : { src, alt: row.alt };
  }
}

function validation(field: string, message: string): BadRequestException {
  return new BadRequestException({
    statusCode: 400,
    error: 'Bad Request',
    message: 'Validation failed',
    issues: [{ path: [field], message }],
  });
}
