import { Inject, Injectable } from '@nestjs/common';
import { demoCoupons, discountPercent, fromPrice } from '@kapda/catalog';
import type {
  Category,
  CategoryView,
  MarketCode,
  Page,
  Product,
  ProductDetailView,
  ProductSort,
  ProductSummaryView,
} from '@kapda/catalog';

import { CATALOGUE_REPOSITORY } from './catalogue.repository';
import type { CatalogueRepository } from './catalogue.repository';
import { InventoryService } from '../inventory/inventory.service';
import type { MarketRecord } from '../market/market.types';
import type { ListProductsQuery } from './dto/list-products.query';

export type {
  CategoryView,
  ProductDetailView,
  ProductSummaryView,
  VariantView,
} from '@kapda/catalog';

@Injectable()
export class CatalogueService {
  private readonly warehouseIds = new Map<MarketCode, Promise<string>>();

  constructor(
    @Inject(CATALOGUE_REPOSITORY) private readonly repo: CatalogueRepository,
    private readonly inventory: InventoryService,
  ) {}

  /** Units that can still be sold, per variant, in the market's warehouse (STK-1, T5.3b). */
  async availability(
    products: readonly Product[],
    market: MarketCode,
  ): Promise<Map<string, number>> {
    const ids = products.flatMap((p) => p.variants.map((v) => v.id));
    if (ids.length === 0) return new Map();
    let warehouse = this.warehouseIds.get(market);
    if (!warehouse) {
      warehouse = this.inventory.warehouseFor(market).then((w) => w.id);
      this.warehouseIds.set(market, warehouse);
      warehouse.catch(() => this.warehouseIds.delete(market));
    }
    return this.inventory.available(ids, await warehouse);
  }

  /** Listing cards for products already known to be sold in the market. */
  async summaries(products: readonly Product[], market: MarketCode): Promise<ProductSummaryView[]> {
    const available = await this.availability(products, market);
    return products.map((p) => toSummary(p, market, inStock(p, available)));
  }

  async listCategories(): Promise<{ items: CategoryView[] }> {
    const categories = await this.repo.listCategories();
    return { items: categories.map(toCategoryView) };
  }

  async listProducts(
    market: MarketRecord,
    query: ListProductsQuery,
  ): Promise<Page<ProductSummaryView>> {
    if (query.ids.length > 0) return this.listByIds(market, query.ids);
    const page = await this.repo.queryProducts({
      market: market.code,
      categorySlug: query.category,
      q: query.q,
      sort: query.sort as ProductSort | undefined,
      page: query.page,
      pageSize: query.pageSize,
    });
    return { ...page, items: await this.summaries(page.items, market.code) };
  }

  /** Cards for explicit ids (wishlist, recently viewed, home collections), in the asked order, only those sold here. */
  async listByIds(market: MarketRecord, ids: string[]): Promise<Page<ProductSummaryView>> {
    const found = await this.repo.findProducts(ids);
    const byId = new Map(found.map((p) => [p.id, p]));
    const sold = ids
      .map((id) => byId.get(id))
      .filter((p): p is Product => p !== undefined && p.markets[market.code].active);
    const items = await this.summaries(sold, market.code);
    return { items, total: items.length, page: 1, pageSize: Math.max(1, ids.length) };
  }

  async getProduct(market: MarketRecord, slug: string): Promise<ProductDetailView | null> {
    const product = await this.repo.getProductBySlug(slug);
    if (!product || !product.markets[market.code].active) return null;
    // The console refuses to switch on a product without an image or price; if one slips through
    // (say the last image was detached later) shoppers get "not found" rather than an error.
    if (!product.media[0] || !fromPrice(product, market.code)) return null;
    const [category, available] = await Promise.all([
      this.repo.getCategoryById(product.categoryId),
      this.availability([product], market.code),
    ]);
    return toDetail(product, category, market, available);
  }
}

function toCategoryView(c: Category): CategoryView {
  return { id: c.id, slug: c.slug, name: c.name, image: c.image, position: c.position };
}

function inStock(p: Product, available: Map<string, number>): boolean {
  return p.variants.some((v) => (available.get(v.id) ?? 0) > 0);
}

function toSummary(p: Product, market: MarketCode, inStock: boolean): ProductSummaryView {
  const price = fromPrice(p, market);
  if (!price || !p.media[0])
    throw new Error(`Product ${p.slug} has no price or media in ${market}`);
  return {
    id: p.id,
    slug: p.slug,
    title: p.title,
    categorySlug: p.categorySlug,
    rating: p.rating,
    ratingCount: p.ratingCount,
    image: p.media[0],
    price,
    inStock,
  };
}

function toDetail(
  p: Product,
  category: Category | null,
  rules: MarketRecord,
  available: Map<string, number>,
): ProductDetailView {
  const market = rules.code;
  const { image: _image, ...summary } = toSummary(p, market, inStock(p, available));
  const marketFlags = p.markets[market];
  return {
    ...summary,
    description: p.description,
    category: { slug: p.categorySlug, name: category?.name ?? p.categorySlug },
    attributes: p.attributes,
    trueToSizePct: p.trueToSizePct,
    media: p.media,
    variants: p.variants.map((v) => ({
      id: v.id,
      sku: v.sku,
      size: v.size,
      colour: v.colour,
      price: {
        amount: v.prices[market].amount,
        mrp: v.prices[market].mrp,
        currency: rules.currency,
        discountPercent: discountPercent(v.prices[market].amount, v.prices[market].mrp),
      },
      inStock: (available.get(v.id) ?? 0) > 0,
    })),
    sizeChart: category?.sizeChart ?? null,
    delivery: { minDays: rules.deliveryDaysMin, maxDays: rules.deliveryDaysMax },
    codAvailable: rules.codAvailable && marketFlags.codAvailable,
    freeDelivery: marketFlags.freeDelivery,
    returnWindowDays: rules.returnWindowDays,
    coupon: demoCoupons[market][0] ?? null,
  };
}
