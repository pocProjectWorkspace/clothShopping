import type { Client } from '@opensearch-project/opensearch';

import { synonymRules } from './synonyms';

type CreateIndexBody = NonNullable<NonNullable<Parameters<Client['indices']['create']>[0]>['body']>;

/** Settings and mappings for a market's products index. Changing them needs a reindex. */
export function productIndexBody(): CreateIndexBody {
  return {
    settings: {
      number_of_shards: 1,
      number_of_replicas: 0,
      analysis: {
        filter: {
          kapda_synonyms: { type: 'synonym_graph', synonyms: synonymRules(), expand: true },
          kapda_edge: { type: 'edge_ngram', min_gram: 2, max_gram: 15 },
        },
        analyzer: {
          kapda_index: {
            type: 'custom',
            tokenizer: 'standard',
            filter: ['lowercase', 'asciifolding'],
          },
          kapda_search: {
            type: 'custom',
            tokenizer: 'standard',
            filter: ['lowercase', 'asciifolding', 'kapda_synonyms'],
          },
          kapda_autocomplete: {
            type: 'custom',
            tokenizer: 'standard',
            filter: ['lowercase', 'asciifolding', 'kapda_edge'],
          },
          kapda_autocomplete_search: {
            type: 'custom',
            tokenizer: 'standard',
            filter: ['lowercase', 'asciifolding'],
          },
        },
      },
    },
    mappings: {
      dynamic: 'false',
      properties: {
        id: { type: 'keyword' },
        slug: { type: 'keyword' },
        title: {
          type: 'text',
          analyzer: 'kapda_index',
          search_analyzer: 'kapda_search',
          fields: { raw: { type: 'keyword' } },
        },
        text: { type: 'text', analyzer: 'kapda_index', search_analyzer: 'kapda_search' },
        suggest: {
          type: 'text',
          analyzer: 'kapda_autocomplete',
          search_analyzer: 'kapda_autocomplete_search',
        },
        categorySlug: { type: 'keyword' },
        categoryName: { type: 'keyword' },
        colour: { type: 'keyword' },
        fabric: { type: 'keyword' },
        sizes: { type: 'keyword' },
        attributes: { type: 'object', enabled: false },
        price: {
          properties: {
            amount: { type: 'long' },
            mrp: { type: 'long' },
            currency: { type: 'keyword' },
            discountPercent: { type: 'integer' },
          },
        },
        rating: { type: 'float' },
        ratingCount: { type: 'integer' },
        inStock: { type: 'boolean' },
        image: { type: 'object', enabled: false },
        mediaCount: { type: 'integer' },
        popularity: { type: 'integer' },
        createdAt: { type: 'date' },
      },
    },
  };
}
