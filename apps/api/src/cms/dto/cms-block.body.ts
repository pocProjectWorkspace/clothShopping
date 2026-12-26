import { z } from 'zod';

import { CMS_PLACEMENTS } from '../../db/schema';

/** A path on this site: one leading slash, no second slash or backslash (which browsers read as another host), no whitespace. */
const Href = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(/^\/(?![/\\])[^\s\\]*$/, 'A path on this site, starting with a single /')
  .refine(
    (h) => {
      try {
        return new URL(h, 'https://site.invalid').origin === 'https://site.invalid';
      } catch {
        return false;
      }
    },
    { message: 'A path on this site, starting with a single /' },
  );
const Instant = z.string().datetime({ offset: true });

export const HeroPayloadSchema = z.object({
  eyebrow: z.string().trim().min(1).max(60),
  title: z.string().trim().min(1).max(80),
  cta: z.string().trim().min(1).max(30),
  href: Href,
});

export const CollectionPayloadSchema = z.object({
  title: z.string().trim().min(1).max(80),
  href: Href.nullable().default(null),
  productIds: z.array(z.string().uuid()).min(1).max(12),
});

export const payloadSchemaFor = (placement: (typeof CMS_PLACEMENTS)[number]) =>
  placement === 'hero' ? HeroPayloadSchema : CollectionPayloadSchema;

/** The payload is checked against the placement in the service, which knows both. */
export const CreateCmsBlockBodySchema = z.object({
  placement: z.enum(CMS_PLACEMENTS),
  payload: z.record(z.string(), z.unknown()),
  startsAt: Instant.nullable().optional(),
  endsAt: Instant.nullable().optional(),
  position: z.number().int().min(0).max(1000).optional(),
});
export type CreateCmsBlockBody = z.infer<typeof CreateCmsBlockBodySchema>;

export const PatchCmsBlockBodySchema = z
  .object({
    payload: z.record(z.string(), z.unknown()).optional(),
    startsAt: Instant.nullable().optional(),
    endsAt: Instant.nullable().optional(),
    position: z.number().int().min(0).max(1000).optional(),
  })
  .refine((b) => Object.keys(b).length > 0, 'Nothing to change');
export type PatchCmsBlockBody = z.infer<typeof PatchCmsBlockBodySchema>;

export const ReorderCmsBodySchema = z.object({
  placement: z.enum(CMS_PLACEMENTS),
  ids: z.array(z.string().uuid()).min(1).max(200),
});
export type ReorderCmsBody = z.infer<typeof ReorderCmsBodySchema>;
