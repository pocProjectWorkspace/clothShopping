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
  constructor(@Inject(CATALOGUE_REPOSITORY) private readonly repo: CatalogueRepository) {}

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
    return { ...page, items: page.items.map((p) => toSummary(p, market.code)) };
  }

  /** Cards for explicit ids (wishlist, recently viewed), in the asked order, only those sold here. */
  private async listByIds(market: MarketRecord, ids: string[]): Promise<Page<ProductSummaryView>> {
    const found = await this.repo.findProducts(ids);
    const byId = new Map(found.map((p) => [p.id, p]));
    const items = ids
      .map((id) => byId.get(id))
      .filter((p): p is Product => p !== undefined && p.markets[market.code].active)
      .map((p) => toSummary(p, market.code));
    return { items, total: items.length, page: 1, pageSize: Math.max(1, ids.length) };
  }

  /** A listing card for a product in a market. */
  summary(product: Product, market: MarketCode): ProductSummaryView {
    return toSummary(product, market);
  }

  async getProduct(market: MarketRecord, slug: string): Promise<ProductDetailView | null> {
    const product = await this.repo.getProductBySlug(slug);
    if (!product || !product.markets[market.code].active) return null;
    // The console refuses to switch on a product without an image or price; if one slips through
    // (say the last image was detached later) shoppers get "not found" rather than an error.
    if (!product.media[0] || !fromPrice(product, market.code)) return null;
    const category = await this.repo.getCategoryById(product.categoryId);
    return toDetail(product, category, market);
  }
}

function toCategoryView(c: Category): CategoryView {
  return { id: c.id, slug: c.slug, name: c.name, image: c.image, position: c.position };
}

function toSummary(p: Product, market: MarketCode): ProductSummaryView {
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
  };
}

function toDetail(p: Product, category: Category | null, rules: MarketRecord): ProductDetailView {
  const market = rules.code;
  const { image: _image, ...summary } = toSummary(p, market);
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
    })),
    sizeChart: category?.sizeChart ?? null,
    delivery: { minDays: rules.deliveryDaysMin, maxDays: rules.deliveryDaysMax },
    codAvailable: rules.codAvailable && marketFlags.codAvailable,
    freeDelivery: marketFlags.freeDelivery,
    returnWindowDays: rules.returnWindowDays,
    coupon: demoCoupons[market][0] ?? null,
  };
}
