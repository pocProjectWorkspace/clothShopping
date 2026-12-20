import { Inject, Injectable } from '@nestjs/common';
import { demoCoupons, discountPercent, fromPrice } from '@kapda/catalog';
import type {
  Category,
  CouponRule,
  Currency,
  FromPrice,
  MarketCode,
  MediaItem,
  Page,
  Product,
  ProductSort,
  SizeChart,
} from '@kapda/catalog';

import { CATALOGUE_REPOSITORY } from './catalogue.repository';
import type { CatalogueRepository } from './catalogue.repository';
import type { MarketRecord } from '../market/market.types';
import type { ListProductsQuery } from './dto/list-products.query';

export interface CategoryView {
  id: string;
  slug: string;
  name: string;
  image: string;
  position: number;
}

export interface ProductSummaryView {
  id: string;
  slug: string;
  title: string;
  categorySlug: string;
  rating: number;
  ratingCount: number;
  image: MediaItem;
  price: FromPrice;
}

export interface VariantView {
  id: string;
  sku: string;
  size: string;
  colour: string;
  price: { amount: number; mrp: number; currency: Currency; discountPercent: number };
}

export interface ProductDetailView extends Omit<ProductSummaryView, 'image'> {
  description: string;
  category: { slug: string; name: string };
  attributes: Record<string, string>;
  trueToSizePct: number;
  media: MediaItem[];
  variants: VariantView[];
  sizeChart: SizeChart | null;
  delivery: { minDays: number; maxDays: number };
  codAvailable: boolean;
  freeDelivery: boolean;
  returnWindowDays: number;
  coupon: CouponRule | null;
}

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

  /** A listing card for a product in a market. */
  summary(product: Product, market: MarketCode): ProductSummaryView {
    return toSummary(product, market);
  }

  async getProduct(market: MarketRecord, slug: string): Promise<ProductDetailView | null> {
    const product = await this.repo.getProductBySlug(slug);
    if (!product || !product.markets[market.code].active) return null;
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
