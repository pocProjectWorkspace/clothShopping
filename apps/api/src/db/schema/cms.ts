import type { CmsPayload } from '@kapda/catalog';
import { char, index, integer, jsonb, pgEnum, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';

import { markets } from './markets';

export const CMS_PLACEMENTS = ['hero', 'collection'] as const;
export type CmsPlacementValue = (typeof CMS_PLACEMENTS)[number];
export const cmsPlacement = pgEnum('cms_placement', CMS_PLACEMENTS);

/** Home page content per market (ADM-1, T5.9a): hero banners and curated collections with a schedule. */
export const cmsBlocks = pgTable(
  'cms_blocks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    market: char('market', { length: 2 })
      .notNull()
      .references(() => markets.code),
    placement: cmsPlacement('placement').notNull(),
    payload: jsonb('payload').$type<CmsPayload>().notNull(),
    startsAt: timestamp('starts_at', { withTimezone: true }),
    endsAt: timestamp('ends_at', { withTimezone: true }),
    position: integer('position').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('cms_blocks_market_idx').on(t.market, t.placement, t.position)],
);

export type CmsBlockRow = typeof cmsBlocks.$inferSelect;
export type NewCmsBlockRow = typeof cmsBlocks.$inferInsert;
