import { Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import type { ProductSort } from '@kapda/catalog';

import { PostgresCatalogueRepository } from '../catalogue/postgres-catalogue.repository';
import type { ProductSummaryView } from '../catalogue/catalogue.service';
import type { MarketRecord } from '../market/market.types';
import type { SearchQuery, SuggestQuery } from './dto/search.query';
import { RATING_STEPS, buildSearchBody, buildSuggestBody } from './search-query';
import { SEARCH_CLIENT, SearchIndexNames } from './search-client';
import type { SearchClient } from './search-client';
import type { SearchDocument } from './search-document';

export interface FacetBucket {
  value: string;
  count: number;
}

export interface SearchFacets {
  sizes: FacetBucket[];
  colours: FacetBucket[];
  fabrics: FacetBucket[];
  price: { min: number; max: number; currency: string } | null;
  ratings: { min: number; count: number }[];
}

export interface SearchResult {
  items: ProductSummaryView[];
  total: number;
  page: number;
  pageSize: number;
  facets: SearchFacets;
}

export interface Suggestions {
  products: { slug: string; title: string }[];
  categories: { slug: string; name: string }[];
}

/** Queries answer within this budget or the request fails over to a 503. */
const QUERY = { requestTimeout: 3000, maxRetries: 1 } as const;

interface TermsAgg {
  buckets: { key: string; doc_count: number }[];
}

@Injectable()
export class SearchService {
  private readonly log = new Logger(SearchService.name);

  constructor(
    @Inject(SEARCH_CLIENT) private readonly client: SearchClient,
    private readonly names: SearchIndexNames,
    private readonly repo: PostgresCatalogueRepository,
  ) {}

  async search(market: MarketRecord, query: SearchQuery): Promise<SearchResult> {
    const body = buildSearchBody({
      q: query.q,
      category: query.category,
      sizes: query.size,
      colour: query.colour,
      fabric: query.fabric,
      priceMin: query.priceMin,
      priceMax: query.priceMax,
      ratingMin: query.ratingMin,
      sort: query.sort as ProductSort | undefined,
      page: query.page,
      pageSize: query.pageSize,
    });
    const res = await this.run(() =>
      this.client.search(
        { index: this.names.alias(market.code), body, track_total_hits: true },
        QUERY,
      ),
    );
    const hits = res.body.hits;
    const aggs = (res.body.aggregations ?? {}) as Record<string, unknown>;
    const total = typeof hits.total === 'number' ? hits.total : (hits.total?.value ?? 0);
    const stats = aggs['price'] as { count: number; min: number | null; max: number | null };
    const ratings = aggs['ratings'] as { buckets: { from?: number; doc_count: number }[] };
    return {
      items: hits.hits.map((h) => toCard(h._source as SearchDocument)),
      total,
      page: query.page,
      pageSize: query.pageSize,
      facets: {
        sizes: buckets(aggs['sizes'] as TermsAgg),
        colours: buckets(aggs['colours'] as TermsAgg),
        fabrics: buckets(aggs['fabrics'] as TermsAgg),
        price:
          stats.count > 0 && stats.min !== null && stats.max !== null
            ? { min: stats.min, max: stats.max, currency: market.currency }
            : null,
        ratings: RATING_STEPS.map((min, i) => ({
          min,
          count: ratings.buckets[i]?.doc_count ?? 0,
        })),
      },
    };
  }

  async suggest(market: MarketRecord, query: SuggestQuery): Promise<Suggestions> {
    const res = await this.run(() =>
      this.client.search(
        { index: this.names.alias(market.code), body: buildSuggestBody(query.q, 6) },
        QUERY,
      ),
    );
    const products = res.body.hits.hits.map((h) => {
      const doc = h._source as Pick<SearchDocument, 'slug' | 'title'>;
      return { slug: doc.slug, title: doc.title };
    });
    const agg = (res.body.aggregations?.['categories'] ?? { buckets: [] }) as TermsAgg;
    const names = new Map((await this.repo.listCategories()).map((c) => [c.slug, c.name]));
    const categories = agg.buckets
      .filter((b) => names.has(b.key))
      .map((b) => ({ slug: b.key, name: names.get(b.key)! }));
    return { products, categories };
  }

  private async run<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await call();
    } catch (err) {
      this.log.error(`Search failed: ${(err as Error).message}`);
      throw new ServiceUnavailableException('Search is unavailable right now');
    }
  }
}

function buckets(agg: TermsAgg | undefined): FacetBucket[] {
  return (agg?.buckets ?? []).map((b) => ({ value: b.key, count: b.doc_count }));
}

function toCard(doc: SearchDocument): ProductSummaryView {
  return {
    id: doc.id,
    slug: doc.slug,
    title: doc.title,
    categorySlug: doc.categorySlug,
    rating: doc.rating,
    ratingCount: doc.ratingCount,
    image: doc.image,
    price: doc.price,
  };
}
