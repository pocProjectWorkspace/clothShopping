import { Inject, Injectable } from '@nestjs/common';
import { marketCodes } from '@kapda/catalog';
import type {
  Category,
  MarketCode,
  Page,
  Product,
  ProductQuery,
  ProductSort,
  Variant,
} from '@kapda/catalog';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';

import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import {
  categories,
  productMarkets,
  productMedia,
  products,
  variantPrices,
  variants,
} from '../db/schema';
import type { CategoryRow, ProductRow } from '../db/schema';
import { MediaService } from '../media/media.service';
import type { CatalogueRepository, VariantHit } from './catalogue.repository';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Prices = Record<MarketCode, { amount: number; mrp: number }>;

/** The catalogue on Postgres. Listing is SQL; each page is then hydrated into shared Product objects. */
@Injectable()
export class PostgresCatalogueRepository implements CatalogueRepository {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    private readonly media: MediaService,
  ) {}

  async listCategories(): Promise<Category[]> {
    const rows = await this.db.select().from(categories).orderBy(asc(categories.position));
    return rows.map(toCategory);
  }

  async getCategoryBySlug(slug: string): Promise<Category | null> {
    const rows = await this.db.select().from(categories).where(eq(categories.slug, slug)).limit(1);
    return rows[0] ? toCategory(rows[0]) : null;
  }

  async getCategoryById(id: string): Promise<Category | null> {
    if (!UUID.test(id)) return null;
    const rows = await this.db.select().from(categories).where(eq(categories.id, id)).limit(1);
    return rows[0] ? toCategory(rows[0]) : null;
  }

  async queryProducts(query: ProductQuery): Promise<Page<Product>> {
    const page = Math.max(1, Math.trunc(query.page ?? 1));
    const pageSize = Math.min(100, Math.max(1, Math.trunc(query.pageSize ?? 24)));
    const market = query.market;

    // Lowest variant price in the market and the MRP that goes with it, for sorting.
    const fp = this.db
      .select({
        productId: variants.productId,
        price: sql<number>`min(${variantPrices.price})`.as('from_price'),
        mrp: sql<number>`(array_agg(${variantPrices.mrp} order by ${variantPrices.price}))[1]`.as(
          'from_mrp',
        ),
      })
      .from(variants)
      .innerJoin(
        variantPrices,
        and(eq(variantPrices.variantId, variants.id), eq(variantPrices.market, market)),
      )
      .where(eq(variants.active, true))
      .groupBy(variants.productId)
      .as('fp');

    const conditions: SQL[] = [eq(products.status, 'live'), eq(productMarkets.active, true)];
    if (query.categorySlug !== undefined) conditions.push(eq(categories.slug, query.categorySlug));
    if (query.q !== undefined) {
      // Title, category and attribute values, one LIKE per word. OpenSearch takes over in T2.8.
      const hay = sql`lower(${products.title} || ' ' || ${categories.slug} || ' ' || coalesce((select string_agg(value, ' ') from jsonb_each_text(${products.attributes})), ''))`;
      for (const word of query.q.trim().toLowerCase().split(/\s+/).filter(Boolean)) {
        conditions.push(sql`${hay} like ${'%' + word.replace(/[%_\\]/g, '\\$&') + '%'}`);
      }
    }
    const where = and(...conditions);

    const matches = this.db
      .select({ id: products.id })
      .from(products)
      .innerJoin(
        productMarkets,
        and(eq(productMarkets.productId, products.id), eq(productMarkets.market, market)),
      )
      .innerJoin(categories, eq(categories.id, products.categoryId))
      .leftJoin(fp, eq(fp.productId, products.id))
      .where(where);

    const [counted] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(matches.as('matches'));
    const total = counted?.count ?? 0;

    const ids = await matches
      .orderBy(...orderBy(query.sort ?? 'popular', fp))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    const items = await this.hydrate(ids.map((r) => r.id));
    const order = new Map(ids.map((r, i) => [r.id, i]));
    items.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
    return { items, total, page, pageSize };
  }

  /** Public lookup: only live products. Admin tooling gets its own methods behind role checks. */
  async getProductBySlug(slug: string): Promise<Product | null> {
    const rows = await this.db
      .select({ id: products.id })
      .from(products)
      .where(and(eq(products.slug, slug), eq(products.status, 'live')))
      .limit(1);
    if (!rows[0]) return null;
    const [product] = await this.hydrate([rows[0].id]);
    return product ?? null;
  }

  async findProducts(ids: readonly string[]): Promise<Product[]> {
    return this.hydrate(
      ids.filter((id) => UUID.test(id)),
      { liveOnly: true },
    );
  }

  async findVariants(variantIds: readonly string[]): Promise<Map<string, VariantHit>> {
    const valid = variantIds.filter((id) => UUID.test(id));
    const hits = new Map<string, VariantHit>();
    if (valid.length === 0) return hits;
    const rows = await this.db
      .select({ id: variants.id, productId: variants.productId })
      .from(variants)
      .innerJoin(products, eq(products.id, variants.productId))
      .where(
        and(inArray(variants.id, valid), eq(variants.active, true), eq(products.status, 'live')),
      );
    const full = await this.hydrate([...new Set(rows.map((r) => r.productId))]);
    const productsById = new Map(full.map((p) => [p.id, p]));
    for (const row of rows) {
      const product = productsById.get(row.productId);
      const variant = product?.variants.find((v) => v.id === row.id);
      if (product && variant) hits.set(row.id, { product, variant });
    }
    return hits;
  }

  /** Ids of every live product, oldest first; the search indexer walks these in chunks. */
  async listLiveProductIds(): Promise<string[]> {
    const rows = await this.db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.status, 'live'))
      .orderBy(asc(products.createdAt), asc(products.id));
    return rows.map((r) => r.id);
  }

  /** Loads full products (markets, media, variants, prices) for a set of ids, live or not by default. */
  async hydrate(ids: readonly string[], opts: { liveOnly?: boolean } = {}): Promise<Product[]> {
    if (ids.length === 0) return [];
    const list = [...ids];
    const productWhere = opts.liveOnly
      ? and(inArray(products.id, list), eq(products.status, 'live'))
      : inArray(products.id, list);
    const [productRows, marketRows, mediaRows, variantRows, priceRows] = await Promise.all([
      this.db
        .select({ product: products, categorySlug: categories.slug })
        .from(products)
        .innerJoin(categories, eq(categories.id, products.categoryId))
        .where(productWhere),
      this.db.select().from(productMarkets).where(inArray(productMarkets.productId, list)),
      this.db
        .select()
        .from(productMedia)
        .where(inArray(productMedia.productId, list))
        .orderBy(asc(productMedia.position)),
      this.db
        .select()
        .from(variants)
        .where(and(inArray(variants.productId, list), eq(variants.active, true)))
        .orderBy(asc(variants.position), asc(variants.sku)),
      this.db
        .select({ price: variantPrices })
        .from(variantPrices)
        .innerJoin(variants, eq(variants.id, variantPrices.variantId))
        .where(inArray(variants.productId, list)),
    ]);
    const pricesByVariant = new Map<string, Prices>();
    for (const { price: vp } of priceRows) {
      const prices = pricesByVariant.get(vp.variantId) ?? emptyPrices();
      prices[vp.market.trim() as MarketCode] = { amount: vp.price, mrp: vp.mrp };
      pricesByVariant.set(vp.variantId, prices);
    }
    return productRows.map(({ product, categorySlug }) =>
      toProduct(
        product,
        categorySlug,
        marketRows.filter((m) => m.productId === product.id),
        mediaRows.filter((m) => m.productId === product.id).map((m) => this.media.toMediaItem(m)),
        variantRows
          .filter((v) => v.productId === product.id)
          .map((v) => ({
            id: v.id,
            sku: v.sku,
            size: v.size,
            colour: v.colour,
            weightG: v.weightG,
            prices: pricesByVariant.get(v.id) ?? emptyPrices(),
          })),
      ),
    );
  }
}

function orderBy(
  sort: ProductSort,
  fp: { price: SQL.Aliased<number>; mrp: SQL.Aliased<number> },
): SQL[] {
  const price = sql`coalesce(${fp.price}, 0)`;
  const off = sql`case when coalesce(${fp.mrp}, 0) > 0 then (${fp.mrp} - ${fp.price})::float / ${fp.mrp} else 0 end`;
  switch (sort) {
    case 'price_asc':
      return [asc(price), asc(products.id)];
    case 'price_desc':
      return [desc(price), asc(products.id)];
    case 'discount':
      return [desc(off), asc(products.id)];
    case 'rating':
      return [desc(products.ratingAvg), desc(products.ratingCount), asc(products.id)];
    case 'new':
      return [desc(products.createdAt), asc(products.id)];
    case 'popular':
      return [desc(products.ratingCount), asc(products.id)];
  }
}

function emptyPrices(): Prices {
  return Object.fromEntries(marketCodes.map((m) => [m, { amount: 0, mrp: 0 }])) as Prices;
}

function toCategory(row: CategoryRow): Category {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    position: row.position,
    image: row.image,
    attributeSet: row.attributeSet,
    sizes: row.sizes,
    ...(row.sizeChart ? { sizeChart: row.sizeChart } : {}),
  };
}

function toProduct(
  row: ProductRow,
  categorySlug: string,
  marketRows: { market: string; active: boolean; codAvailable: boolean; freeDelivery: boolean }[],
  media: Product['media'],
  variantList: Variant[],
): Product {
  const marketsOut = Object.fromEntries(
    marketCodes.map((code) => {
      const m = marketRows.find((r) => r.market.trim() === code);
      return [
        code,
        {
          active: m?.active ?? false,
          codAvailable: m?.codAvailable ?? false,
          freeDelivery: m?.freeDelivery ?? false,
        },
      ];
    }),
  ) as Product['markets'];
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    categoryId: row.categoryId,
    categorySlug,
    attributes: row.attributes,
    rating: Number(row.ratingAvg),
    ratingCount: row.ratingCount,
    trueToSizePct: Math.round(Number(row.trueToSize) * 100),
    media,
    variants: variantList,
    markets: marketsOut,
    createdAt: row.createdAt.toISOString(),
  };
}
