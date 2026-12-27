import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AdminProductView, AdminVariantView, MarketCode, Page } from '@kapda/catalog';
import { and, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';

import { AuditService } from '../audit/audit.service';
import { APP_CONFIG } from '../config/config';
import type { AppConfig } from '../config/config';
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
import { uuidv7 } from '../db/uuid';
import { MediaService } from '../media/media.service';
import type { Tx } from '../orders/orders.service';
import { assertCatalogueEditable } from '../sync/catalogue-managed';
import { CatalogueEvents } from './catalogue.events';
import type {
  AdminListProductsQuery,
  CreateProductBody,
  CreateVariantBody,
  MarketSettingsBody,
  MediaOrderBody,
  PatchProductBody,
  PatchVariantBody,
  PriceBody,
} from './dto/admin-products.body';

export interface StaffActor {
  id: string;
  ip?: string | undefined;
}

const UUID = /^[0-9a-f-]{36}$/;

/**
 * Product, variant, price and market writes for the console (T5.2a, ADM-1). Every write runs in
 * one transaction with an audit row, then raises a catalogue event so search reindexes. Shoppers
 * only ever see products that are `live` and switched on for their market.
 */
@Injectable()
export class AdminProductsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    private readonly audit: AuditService,
    private readonly events: CatalogueEvents,
    private readonly media: MediaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async list(query: AdminListProductsQuery): Promise<Page<AdminProductView>> {
    const filters = [];
    if (query.status) filters.push(eq(products.status, query.status));
    if (query.category) filters.push(eq(products.categoryId, query.category));
    if (query.q) {
      const needle = `%${query.q.replaceAll('%', '\\%')}%`;
      const skuMatch = this.db
        .select({ id: variants.productId })
        .from(variants)
        .where(ilike(variants.sku, needle));
      filters.push(
        or(
          ilike(products.title, needle),
          ilike(products.slug, needle),
          inArray(products.id, skuMatch),
        ),
      );
    }
    const where = filters.length ? and(...filters) : undefined;
    const [count] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(products)
      .where(where);
    const rows = await this.db
      .select({ id: products.id })
      .from(products)
      .where(where)
      .orderBy(desc(products.createdAt))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);
    const items = await this.views(rows.map((r) => r.id));
    return { items, total: count?.total ?? 0, page: query.page, pageSize: query.pageSize };
  }

  async get(id: string): Promise<AdminProductView> {
    if (!UUID.test(id)) throw new NotFoundException('Product not found');
    const [view] = await this.views([id]);
    if (!view) throw new NotFoundException('Product not found');
    return view;
  }

  async create(body: CreateProductBody, actor: StaffActor): Promise<AdminProductView> {
    assertCatalogueEditable(this.config);
    const id = uuidv7();
    await this.write(id, actor, 'product.create', async (tx) => {
      await tx.insert(products).values({ id, ...body });
      return { before: null, after: body };
    });
    return this.get(id);
  }

  async patch(id: string, body: PatchProductBody, actor: StaffActor): Promise<AdminProductView> {
    assertCatalogueEditable(this.config);
    const before = await this.get(id);
    if (body.status === 'live' && before.status !== 'live') {
      for (const market of Object.keys(before.markets) as MarketCode[]) {
        if (before.markets[market]?.active) assertSellable(before, market);
      }
    }
    await this.write(id, actor, 'product.update', async (tx) => {
      await tx
        .update(products)
        .set({ ...body, updatedAt: new Date() })
        .where(eq(products.id, id));
      return { before: pick(before, Object.keys(body)), after: body };
    });
    return this.get(id);
  }

  async setMarket(
    id: string,
    market: MarketCode,
    body: MarketSettingsBody,
    actor: StaffActor,
  ): Promise<AdminProductView> {
    const before = await this.get(id);
    if (body.active && before.status === 'live') assertSellable(before, market);
    await this.write(id, actor, 'product.market', async (tx) => {
      await tx
        .insert(productMarkets)
        .values({ productId: id, market, ...body })
        .onConflictDoUpdate({
          target: [productMarkets.productId, productMarkets.market],
          set: body,
        });
      return { before: { market, ...before.markets[market] }, after: { market, ...body } };
    });
    return this.get(id);
  }

  async createVariant(
    productId: string,
    body: CreateVariantBody,
    actor: StaffActor,
  ): Promise<AdminProductView> {
    assertCatalogueEditable(this.config);
    await this.get(productId);
    const id = uuidv7();
    await this.write(productId, actor, 'variant.create', async (tx) => {
      await tx.insert(variants).values({ id, productId, ...body });
      return { before: null, after: { variantId: id, ...body } };
    });
    return this.get(productId);
  }

  async patchVariant(
    productId: string,
    variantId: string,
    body: PatchVariantBody,
    actor: StaffActor,
  ): Promise<AdminProductView> {
    assertCatalogueEditable(this.config);
    const before = await this.variantOf(productId, variantId);
    await this.write(productId, actor, 'variant.update', async (tx) => {
      await tx
        .update(variants)
        .set({ ...body, updatedAt: new Date() })
        .where(eq(variants.id, variantId));
      return {
        before: { variantId, ...pick(before, Object.keys(body)) },
        after: { variantId, ...body },
      };
    });
    return this.get(productId);
  }

  /** Removes a variant nobody has ordered; one that has been sold can only be switched off. */
  async deleteVariant(productId: string, variantId: string, actor: StaffActor): Promise<void> {
    assertCatalogueEditable(this.config);
    const before = await this.variantOf(productId, variantId);
    await this.write(productId, actor, 'variant.delete', async (tx) => {
      await tx.delete(variants).where(eq(variants.id, variantId));
      return { before: { variantId, sku: before.sku }, after: null };
    });
  }

  async setPrice(
    productId: string,
    variantId: string,
    market: MarketCode,
    body: PriceBody,
    actor: StaffActor,
  ): Promise<AdminProductView> {
    const before = await this.variantOf(productId, variantId);
    await this.write(productId, actor, 'variant.price', async (tx) => {
      await tx
        .insert(variantPrices)
        .values({ variantId, market, ...body })
        .onConflictDoUpdate({ target: [variantPrices.variantId, variantPrices.market], set: body });
      return {
        before: { variantId, market, ...(before.prices[market] ?? {}) },
        after: { variantId, market, ...body },
      };
    });
    return this.get(productId);
  }

  /** Puts the images in the given order; the list must name each of the product's images once. */
  async reorderMedia(
    productId: string,
    body: MediaOrderBody,
    actor: StaffActor,
  ): Promise<AdminProductView> {
    assertCatalogueEditable(this.config);
    const before = await this.get(productId);
    const current = before.media.map((m) => m.id).sort();
    const given = [...body.ids].sort();
    if (current.length !== given.length || current.some((id, i) => id !== given[i])) {
      throw new BadRequestException('List every image of this product exactly once');
    }
    await this.write(productId, actor, 'product.media.reorder', async (tx) => {
      for (const [position, id] of body.ids.entries()) {
        await tx.update(productMedia).set({ position }).where(eq(productMedia.id, id));
      }
      return { before: before.media.map((m) => m.id), after: body.ids };
    });
    return this.get(productId);
  }

  private async variantOf(productId: string, variantId: string): Promise<AdminVariantView> {
    const product = await this.get(productId);
    const variant = product.variants.find((v) => v.id === variantId);
    if (!variant) throw new NotFoundException('Variant not found');
    return variant;
  }

  /** One transaction: the change, then its audit row; afterwards the catalogue event. */
  private async write(
    productId: string,
    actor: StaffActor,
    action: string,
    change: (tx: Tx) => Promise<{ before: unknown; after: unknown }>,
  ): Promise<void> {
    try {
      await this.db.transaction(async (tx) => {
        const { before, after } = await change(tx);
        await this.audit.record(
          {
            actorId: actor.id,
            action,
            entity: 'product',
            entityId: productId,
            before,
            after,
            ip: actor.ip,
          },
          tx,
        );
      });
    } catch (err) {
      throw translate(err);
    }
    await this.events.productChanged(productId);
  }

  private async views(ids: string[]): Promise<AdminProductView[]> {
    if (ids.length === 0) return [];
    const [productRows, marketRows, mediaRows, variantRows, priceRows] = await Promise.all([
      this.db
        .select({ product: products, categorySlug: categories.slug })
        .from(products)
        .innerJoin(categories, eq(categories.id, products.categoryId))
        .where(inArray(products.id, ids)),
      this.db.select().from(productMarkets).where(inArray(productMarkets.productId, ids)),
      this.db
        .select()
        .from(productMedia)
        .where(inArray(productMedia.productId, ids))
        .orderBy(productMedia.position),
      this.db
        .select()
        .from(variants)
        .where(inArray(variants.productId, ids))
        .orderBy(variants.position, variants.createdAt),
      this.db
        .select({ price: variantPrices })
        .from(variantPrices)
        .innerJoin(variants, eq(variants.id, variantPrices.variantId))
        .where(inArray(variants.productId, ids)),
    ]);
    const byId = new Map(
      productRows.map(({ product, categorySlug }) => {
        const view: AdminProductView = {
          id: product.id,
          slug: product.slug,
          title: product.title,
          description: product.description,
          categoryId: product.categoryId,
          categorySlug,
          attributes: product.attributes,
          status: product.status,
          markets: {},
          media: mediaRows
            .filter((m) => m.productId === product.id)
            .map((m) => ({
              id: m.id,
              src: this.media.toMediaItem(m).src,
              alt: m.alt,
              position: m.position,
            })),
          variants: variantRows
            .filter((v) => v.productId === product.id)
            .map((v) => ({
              id: v.id,
              sku: v.sku,
              size: v.size,
              colour: v.colour,
              weightG: v.weightG,
              barcode: v.barcode,
              active: v.active,
              position: v.position,
              prices: {},
            })),
          createdAt: product.createdAt.toISOString(),
          updatedAt: product.updatedAt.toISOString(),
        };
        return [product.id, view];
      }),
    );
    for (const m of marketRows) {
      const view = byId.get(m.productId);
      if (view) {
        view.markets[m.market as MarketCode] = {
          active: m.active,
          freeDelivery: m.freeDelivery,
          codAvailable: m.codAvailable,
        };
      }
    }
    const variantIndex = new Map<string, AdminVariantView>();
    for (const view of byId.values()) for (const v of view.variants) variantIndex.set(v.id, v);
    for (const { price } of priceRows) {
      const v = variantIndex.get(price.variantId);
      if (v) v.prices[price.market as MarketCode] = { price: price.price, mrp: price.mrp };
    }
    return ids.map((id) => byId.get(id)).filter((v): v is AdminProductView => Boolean(v));
  }
}

/**
 * Shoppers only ever see a product that has an image and at least one active variant priced in
 * their market; the console refuses to switch one on before then rather than show a broken page.
 */
function assertSellable(product: AdminProductView, market: MarketCode): void {
  if (product.media.length === 0) {
    throw new ConflictException('Add at least one image before switching the product on');
  }
  if (!product.variants.some((v) => v.active && v.prices[market])) {
    throw new ConflictException(
      `Price at least one variant for ${market} before switching the product on`,
    );
  }
}

function pick(obj: object, keys: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of keys) out[k] = (obj as Record<string, unknown>)[k];
  return out;
}

/** Maps Postgres constraint failures onto the API's own answers. */
function translate(err: unknown): unknown {
  const code =
    (err as { code?: string; cause?: { code?: string; constraint?: string } }).code ??
    (err as { cause?: { code?: string } }).cause?.code;
  const constraint =
    (err as { constraint?: string }).constraint ??
    (err as { cause?: { constraint?: string } }).cause?.constraint ??
    '';
  if (code === '23505') {
    return new ConflictException(
      constraint.includes('sku') ? 'That SKU is already in use' : 'That slug is already in use',
    );
  }
  if (code === '23503') {
    return constraint.includes('category')
      ? new BadRequestException('Unknown category')
      : new ConflictException(
          'This variant has been ordered; switch it off instead of deleting it',
        );
  }
  return err;
}
