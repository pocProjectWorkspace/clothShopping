import type { ProductSort } from '@kapda/catalog';
import type { Client } from '@opensearch-project/opensearch';

export type SearchSort = ProductSort;

/** The client's own request types, so a malformed body fails to compile rather than at runtime. */
export type SearchRequestBody = NonNullable<NonNullable<Parameters<Client['search']>[0]>['body']>;
type QueryContainer = NonNullable<SearchRequestBody['query']>;
type SortClause = Record<string, 'asc' | 'desc'>;
type Aggregations = NonNullable<SearchRequestBody['aggs']>;

export interface SearchParams {
  q?: string;
  category?: string;
  sizes?: string[];
  colour?: string;
  fabric?: string;
  /** Minor units of the request market. */
  priceMin?: number;
  priceMax?: number;
  ratingMin?: number;
  sort?: SearchSort;
  page: number;
  pageSize: number;
}

export interface SearchBody extends SearchRequestBody {
  query: { bool: { must: QueryContainer[]; filter: QueryContainer[] } };
  sort: SortClause[];
  from: number;
  size: number;
  aggs: Aggregations;
}

export const RATING_STEPS = [4, 3, 2] as const;

/** The OpenSearch request for one search page. Filters narrow the facets too (conjunctive facets). */
export function buildSearchBody(params: SearchParams): SearchBody {
  const must: QueryContainer[] = [];
  if (params.q) {
    must.push({
      multi_match: {
        query: params.q,
        fields: ['title^3', 'text'],
        fuzziness: 'AUTO',
        prefix_length: 1,
        operator: 'and',
      },
    });
  }
  const filter: QueryContainer[] = [];
  if (params.category) filter.push({ term: { categorySlug: params.category } });
  if (params.sizes?.length) filter.push({ terms: { sizes: params.sizes } });
  if (params.colour) filter.push({ term: { colour: params.colour } });
  if (params.fabric) filter.push({ term: { fabric: params.fabric } });
  if (params.priceMin !== undefined || params.priceMax !== undefined) {
    const range: Record<string, number> = {};
    if (params.priceMin !== undefined) range['gte'] = params.priceMin;
    if (params.priceMax !== undefined) range['lte'] = params.priceMax;
    filter.push({ range: { 'price.amount': range } });
  }
  if (params.ratingMin !== undefined) filter.push({ range: { rating: { gte: params.ratingMin } } });

  return {
    query: { bool: { must, filter } },
    sort: sortClauses(params.sort, Boolean(params.q)),
    from: (params.page - 1) * params.pageSize,
    size: params.pageSize,
    aggs: {
      sizes: termsAgg('sizes', 30),
      colours: termsAgg('colour', 30),
      fabrics: termsAgg('fabric', 30),
      price: { stats: { field: 'price.amount' } },
      ratings: { range: { field: 'rating', ranges: RATING_STEPS.map((from) => ({ from })) } },
    },
  };
}

function sortClauses(sort: SearchSort | undefined, hasQuery: boolean): SortClause[] {
  const tie: SortClause = { id: 'asc' };
  if (!sort) {
    return hasQuery
      ? [{ _score: 'desc' }, { popularity: 'desc' }, tie]
      : [{ popularity: 'desc' }, tie];
  }
  switch (sort) {
    case 'popular':
      return [{ popularity: 'desc' }, tie];
    case 'price_asc':
      return [{ 'price.amount': 'asc' }, tie];
    case 'price_desc':
      return [{ 'price.amount': 'desc' }, tie];
    case 'discount':
      return [{ 'price.discountPercent': 'desc' }, tie];
    case 'rating':
      return [{ rating: 'desc' }, { ratingCount: 'desc' }, tie];
    case 'new':
      return [{ createdAt: 'desc' }, tie];
  }
}

/** The client's TermsAggregationFields type lacks `field` (it is a valid, required parameter). */
function termsAgg(field: string, size: number): Aggregations[string] {
  return { terms: { field, size } } as unknown as Aggregations[string];
}

/** Autocomplete: prefix match on the edge n-gram field, plus the categories those hits fall in. */
export function buildSuggestBody(prefix: string, size: number): SearchRequestBody {
  return {
    query: { match: { suggest: { query: prefix, operator: 'and' } } },
    size,
    _source: ['slug', 'title', 'categorySlug', 'categoryName'],
    aggs: { categories: termsAgg('categorySlug', 3) },
  };
}
