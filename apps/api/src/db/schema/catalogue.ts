import type { SizeChart } from '@kapda/catalog';

import type { StoredSource } from '../../media/media.service';
import {
  bigint,
  boolean,
  char,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

import { users } from './identity';
import { markets } from './markets';

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
};

export const productStatus = pgEnum('product_status', ['draft', 'live', 'archived']);
export const mediaKind = pgEnum('media_kind', ['image', 'video']);
export const reviewFit = pgEnum('review_fit', ['small', 'true', 'large']);
export const reviewStatus = pgEnum('review_status', ['pending', 'published', 'rejected']);

export const categories = pgTable('categories', {
  id: uuid('id').primaryKey(),
  parentId: uuid('parent_id'),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  /** Attribute names that drive filters for this category. */
  attributeSet: jsonb('attribute_set').$type<string[]>().notNull().default([]),
  sizes: jsonb('sizes').$type<string[]>().notNull().default([]),
  sizeChart: jsonb('size_chart').$type<SizeChart>(),
  image: text('image').notNull().default(''),
  hsnCode: text('hsn_code'),
  position: integer('position').notNull().default(0),
  ...timestamps,
});

export const products = pgTable(
  'products',
  {
    id: uuid('id').primaryKey(),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id),
    slug: text('slug').notNull().unique(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    attributes: jsonb('attributes').$type<Record<string, string>>().notNull().default({}),
    status: productStatus('status').notNull().default('draft'),
    ratingAvg: numeric('rating_avg', { precision: 2, scale: 1 }).notNull().default('0'),
    ratingCount: integer('rating_count').notNull().default(0),
    /** Share of reviewers who found the fit true to size, 0.00 to 1.00. */
    trueToSize: numeric('true_to_size', { precision: 3, scale: 2 }).notNull().default('0'),
    ...timestamps,
  },
  (t) => [index('products_category_status_idx').on(t.categoryId, t.status)],
);

/** One shared catalogue; each product is switched on per market (CAT-3). */
export const productMarkets = pgTable(
  'product_markets',
  {
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    market: char('market', { length: 2 })
      .notNull()
      .references(() => markets.code),
    active: boolean('active').notNull().default(false),
    freeDelivery: boolean('free_delivery').notNull().default(false),
    codAvailable: boolean('cod_available').notNull().default(true),
  },
  (t) => [
    primaryKey({ columns: [t.productId, t.market] }),
    index('product_markets_market_active_idx').on(t.market, t.active),
  ],
);

export const productMedia = pgTable(
  'product_media',
  {
    id: uuid('id').primaryKey(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    /** Object key in the media bucket; demo assets use a site-relative path. */
    s3Key: text('s3_key').notNull(),
    kind: mediaKind('kind').notNull().default('image'),
    position: integer('position').notNull().default(0),
    alt: text('alt').notNull().default(''),
    width: integer('width'),
    height: integer('height'),
    /** Resized renditions written by the media pipeline (keys, not URLs). */
    sources: jsonb('sources').$type<StoredSource[]>().notNull().default([]),
  },
  (t) => [index('product_media_product_idx').on(t.productId)],
);

export const variants = pgTable(
  'variants',
  {
    id: uuid('id').primaryKey(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    sku: text('sku').notNull().unique(),
    size: text('size').notNull(),
    colour: text('colour').notNull(),
    weightG: integer('weight_g').notNull().default(0),
    barcode: text('barcode'),
    active: boolean('active').notNull().default(true),
    /** Display order within the product (size order from the category). */
    position: integer('position').notNull().default(0),
    ...timestamps,
  },
  (t) => [index('variants_product_idx').on(t.productId)],
);

/** Price and MRP per market, in that market's minor units (CAT-2, CAT-3). */
export const variantPrices = pgTable(
  'variant_prices',
  {
    variantId: uuid('variant_id')
      .notNull()
      .references(() => variants.id, { onDelete: 'cascade' }),
    market: char('market', { length: 2 })
      .notNull()
      .references(() => markets.code),
    price: bigint('price', { mode: 'number' }).notNull(),
    mrp: bigint('mrp', { mode: 'number' }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.variantId, t.market] })],
);

/** The last catalogue sync envelope applied per product on a target stack (T6.4a). */
export const catalogueSyncState = pgTable('catalogue_sync_state', {
  productId: uuid('product_id')
    .primaryKey()
    .references(() => products.id, { onDelete: 'cascade' }),
  eventId: text('event_id').notNull(),
  emittedAt: timestamp('emitted_at', { withTimezone: true }).notNull(),
  appliedAt: timestamp('applied_at', { withTimezone: true }).notNull().defaultNow(),
});

export const reviews = pgTable(
  'reviews',
  {
    id: uuid('id').primaryKey(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    /** Becomes a foreign key once order_items exists (phase 3). */
    orderItemId: uuid('order_item_id').unique(),
    rating: smallint('rating').notNull(),
    body: text('body'),
    fit: reviewFit('fit'),
    photos: jsonb('photos').$type<string[]>().notNull().default([]),
    status: reviewStatus('status').notNull().default('pending'),
    ...timestamps,
  },
  (t) => [index('reviews_product_status_idx').on(t.productId, t.status)],
);

export const wishlistItems = pgTable(
  'wishlist_items',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.productId] })],
);

export type CategoryRow = typeof categories.$inferSelect;
export type ProductRow = typeof products.$inferSelect;
export type VariantRow = typeof variants.$inferSelect;
