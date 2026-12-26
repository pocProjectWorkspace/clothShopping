import { createHmac } from 'node:crypto';
import { z } from 'zod';

import { digestsMatch } from '../common/webhook';

const Uuid = z.string().uuid();
const Iso = z.string().datetime({ offset: true });

/**
 * What the source stack publishes for one product (T6.4a): the shared catalogue and nothing
 * market-local. Every object is strict, so a price, a market switch, a rating or a stock figure
 * can never ride along by accident.
 */
export const CatalogueSyncEnvelopeSchema = z
  .object({
    version: z.literal(1),
    eventId: Uuid,
    emittedAt: Iso,
    source: z.enum(['IN', 'AE']),
    category: z
      .object({
        id: Uuid,
        parentId: Uuid.nullable(),
        slug: z.string().min(1),
        name: z.string().min(1),
        attributeSet: z.array(z.string()),
        sizes: z.array(z.string()),
        sizeChart: z
          .object({
            unit: z.literal('cm'),
            columns: z.array(z.string()),
            rows: z.array(z.object({ size: z.string(), values: z.array(z.number()) }).strict()),
          })
          .strict()
          .nullable(),
        image: z.string(),
        hsnCode: z.string().nullable(),
        position: z.number().int(),
      })
      .strict(),
    product: z
      .object({
        id: Uuid,
        categoryId: Uuid,
        slug: z.string().min(1),
        title: z.string().min(1),
        description: z.string(),
        attributes: z.record(z.string(), z.string()),
        status: z.enum(['draft', 'live', 'archived']),
        createdAt: Iso,
        updatedAt: Iso,
      })
      .strict(),
    media: z.array(
      z
        .object({
          id: Uuid,
          s3Key: z.string().min(1),
          kind: z.enum(['image', 'video']),
          position: z.number().int(),
          alt: z.string(),
          width: z.number().int().nullable(),
          height: z.number().int().nullable(),
          sources: z.array(
            z
              .object({
                format: z.enum(['avif', 'webp']),
                width: z.number().int(),
                key: z.string(),
              })
              .strict(),
          ),
          /** Every object behind this row with its URL on the source CDN, for the target to copy. */
          files: z.array(z.object({ key: z.string().min(1), url: z.string().url() }).strict()),
        })
        .strict(),
    ),
    variants: z.array(
      z
        .object({
          id: Uuid,
          sku: z.string().min(1),
          size: z.string(),
          colour: z.string(),
          weightG: z.number().int(),
          barcode: z.string().nullable(),
          active: z.boolean(),
          position: z.number().int(),
          createdAt: Iso,
          updatedAt: Iso,
        })
        .strict(),
    ),
  })
  .strict();

export type CatalogueSyncEnvelope = z.infer<typeof CatalogueSyncEnvelopeSchema>;

export const SYNC_SIGNATURE_HEADER = 'x-sync-signature';

/** Hex HMAC-SHA256 of the exact bytes posted, keyed with the shared `CATALOGUE_SYNC_SECRET`. */
export function signCatalogueSync(secret: string, rawBody: string): string {
  return createHmac('sha256', secret).update(rawBody).digest('hex');
}

export function verifyCatalogueSync(
  secret: string,
  rawBody: string,
  signature: string | undefined,
): boolean {
  return digestsMatch(signCatalogueSync(secret, rawBody), signature);
}
