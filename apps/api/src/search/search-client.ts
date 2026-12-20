import { Inject, Injectable } from '@nestjs/common';
import type { MarketCode } from '@kapda/catalog';
import type { Client } from '@opensearch-project/opensearch';

import { APP_CONFIG } from '../config/config';
import type { AppConfig } from '../config/config';

export type SearchClient = Client;
export const SEARCH_CLIENT = Symbol('SearchClient');

/** Index naming: `{prefix}_products_{market}` is an alias over one dated physical index. */
@Injectable()
export class SearchIndexNames {
  private readonly prefix: string;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.prefix = config.search.indexPrefix;
  }

  alias(market: MarketCode): string {
    return `${this.prefix}_products_${market.toLowerCase()}`;
  }

  /** A new physical index name for a reindex. */
  fresh(market: MarketCode): string {
    const nonce = Math.random().toString(36).slice(2, 6);
    return `${this.alias(market)}_${Date.now().toString(36)}${nonce}`;
  }

  /** The empty index created at start-up so the alias always exists; the same name on every instance. */
  bootstrap(market: MarketCode): string {
    return `${this.alias(market)}_bootstrap`;
  }

  /** True when `index` is a physical index behind the market alias. */
  belongsTo(index: string, market: MarketCode): boolean {
    return index.startsWith(`${this.alias(market)}_`);
  }
}
