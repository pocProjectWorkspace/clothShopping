import { Global, Inject, Module } from '@nestjs/common';
import type { OnApplicationShutdown } from '@nestjs/common';
import { Client } from '@opensearch-project/opensearch';

import { CatalogueModule } from '../catalogue/catalogue.module';
import { InventoryModule } from '../inventory/inventory.module';
import { APP_CONFIG } from '../config/config';
import type { AppConfig } from '../config/config';
import { SEARCH_CLIENT, SearchIndexNames } from './search-client';
import type { SearchClient } from './search-client';
import { SearchIndexer } from './search-indexer';
import { SearchController } from './search.controller';
import { SearchService } from './search.service';

export { SEARCH_CLIENT, SearchIndexNames } from './search-client';
export type { SearchClient } from './search-client';

@Global()
@Module({
  imports: [CatalogueModule, InventoryModule],
  controllers: [SearchController],
  providers: [
    {
      provide: SEARCH_CLIENT,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig): SearchClient =>
        // Queries pass their own short timeout; index administration can take seconds on a cold node.
        new Client({ node: config.opensearchUrl, requestTimeout: 30000, maxRetries: 1 }),
    },
    SearchIndexNames,
    SearchIndexer,
    SearchService,
  ],
  exports: [SEARCH_CLIENT, SearchIndexNames, SearchIndexer, SearchService],
})
export class SearchModule implements OnApplicationShutdown {
  constructor(@Inject(SEARCH_CLIENT) private readonly client: SearchClient) {}

  async onApplicationShutdown(): Promise<void> {
    await this.client.close();
  }
}
