import { describe, expect, it } from 'vitest';

import { buildSearchBody, buildSuggestBody } from './search-query';

describe('buildSearchBody', () => {
  it('matches title and text with typo tolerance and synonyms, ranking by relevance then popularity', () => {
    const body = buildSearchBody({ q: 'kurta', page: 1, pageSize: 24 });
    const must = (body.query as { bool: { must: unknown[] } }).bool.must;
    expect(must).toEqual([
      {
        multi_match: {
          query: 'kurta',
          fields: ['title^3', 'text'],
          fuzziness: 'AUTO',
          prefix_length: 1,
          operator: 'and',
        },
      },
    ]);
    expect(body.sort).toEqual([{ _score: 'desc' }, { popularity: 'desc' }, { id: 'asc' }]);
    expect(body.from).toBe(0);
    expect(body.size).toBe(24);
  });

  it('browses by popularity without a query and pages from the right offset', () => {
    const body = buildSearchBody({ page: 3, pageSize: 10 });
    expect((body.query as { bool: { must: unknown[] } }).bool.must).toEqual([]);
    expect(body.sort).toEqual([{ popularity: 'desc' }, { id: 'asc' }]);
    expect(body.from).toBe(20);
  });

  it('turns every filter into a clause that also narrows the facets', () => {
    const body = buildSearchBody({
      category: 'kurtis',
      sizes: ['M', 'L'],
      colour: 'Mustard',
      fabric: 'Cotton',
      priceMin: 50000,
      priceMax: 200000,
      ratingMin: 4,
      sort: 'price_asc',
      page: 1,
      pageSize: 24,
    });
    const filter = (body.query as { bool: { filter: unknown[] } }).bool.filter;
    expect(filter).toEqual([
      { term: { categorySlug: 'kurtis' } },
      { terms: { sizes: ['M', 'L'] } },
      { term: { colour: 'Mustard' } },
      { term: { fabric: 'Cotton' } },
      { range: { 'price.amount': { gte: 50000, lte: 200000 } } },
      { range: { rating: { gte: 4 } } },
    ]);
    expect(body.sort).toEqual([{ 'price.amount': 'asc' }, { id: 'asc' }]);
    expect(Object.keys(body.aggs!)).toEqual(['sizes', 'colours', 'fabrics', 'price', 'ratings']);
  });

  it('maps every catalogue sort', () => {
    const sortOf = (sort: Parameters<typeof buildSearchBody>[0]['sort']) =>
      buildSearchBody({ sort, page: 1, pageSize: 1 }).sort;
    expect(sortOf('price_desc')).toEqual([{ 'price.amount': 'desc' }, { id: 'asc' }]);
    expect(sortOf('discount')).toEqual([{ 'price.discountPercent': 'desc' }, { id: 'asc' }]);
    expect(sortOf('rating')).toEqual([{ rating: 'desc' }, { ratingCount: 'desc' }, { id: 'asc' }]);
    expect(sortOf('new')).toEqual([{ createdAt: 'desc' }, { id: 'asc' }]);
    expect(sortOf('popular')).toEqual([{ popularity: 'desc' }, { id: 'asc' }]);
  });
});

describe('buildSuggestBody', () => {
  it('prefix-matches the autocomplete field and groups the categories of the hits', () => {
    const body = buildSuggestBody('kur', 6);
    expect(body.query).toEqual({ match: { suggest: { query: 'kur', operator: 'and' } } });
    expect(body.size).toBe(6);
    expect(body._source).toEqual(['slug', 'title', 'categorySlug', 'categoryName']);
    expect(body.aggs).toEqual({ categories: { terms: { field: 'categorySlug', size: 3 } } });
  });
});
