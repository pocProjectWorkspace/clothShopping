import { Inject, Injectable, Logger } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { marketCodes } from '@kapda/catalog';
import type { MarketCode, Product } from '@kapda/catalog';

import { CatalogueEvents } from '../catalogue/catalogue.events';
import { PostgresCatalogueRepository } from '../catalogue/postgres-catalogue.repository';
import { InventoryService } from '../inventory/inventory.service';
import { productIndexBody } from './index-settings';
import { toSearchDocument } from './search-document';
import { SEARCH_CLIENT, SearchIndexNames } from './search-client';
import type { SearchClient } from './search-client';

const CHUNK = 200;
/** Creating or dropping an index is slow and must never be retried blindly (the retry would collide). */
const ADMIN = { requestTimeout: 60000, maxRetries: 0 } as const;

/** Keeps one products index per market in step with the Postgres catalogue. */
@Injectable()
export class SearchIndexer implements OnModuleInit {
  private readonly log = new Logger(SearchIndexer.name);

  constructor(
    @Inject(SEARCH_CLIENT) private readonly client: SearchClient,
    private readonly names: SearchIndexNames,
    private readonly repo: PostgresCatalogueRepository,
    private readonly events: CatalogueEvents,
    private readonly inventory: InventoryService,
  ) {}

  /** Which of these products have a sellable unit in the market's warehouse (T5.3b). */
  private async inStock(products: Product[], market: MarketCode): Promise<Set<string>> {
    const ids = products.flatMap((p) => p.variants.map((v) => v.id));
    if (ids.length === 0) return new Set();
    const warehouse = await this.inventory.warehouseFor(market);
    const available = await this.inventory.available(ids, warehouse.id);
    return new Set(
      products
        .filter((p) => p.variants.some((v) => (available.get(v.id) ?? 0) > 0))
        .map((p) => p.id),
    );
  }

  async onModuleInit(): Promise<void> {
    this.events.onProductChanged((id) => this.indexProduct(id));
    try {
      await this.ensureIndexes();
    } catch (err) {
      // Search is not needed to serve the catalogue; /health reports the outage.
      this.log.warn(`OpenSearch unavailable at start-up: ${(err as Error).message}`);
    }
  }

  /**
   * Creates an empty index behind each market alias that has none yet. Safe when several
   * instances start at once: the bootstrap index has a fixed name, so the loser just gets a 400.
   */
  async ensureIndexes(): Promise<void> {
    for (const market of marketCodes) {
      const alias = this.names.alias(market);
      const exists = await this.client.indices.existsAlias({ name: alias });
      if (exists.body) continue;
      const index = this.names.bootstrap(market);
      await this.client.indices.create(
        { index, body: productIndexBody() },
        { ...ADMIN, ignore: [400] },
      );
      await this.client.indices.putAlias({ index, name: alias }, ADMIN);
    }
  }

  /** Builds a fresh index per market from Postgres, then swaps the alias and drops the old one. */
  async reindexAll(): Promise<Record<MarketCode, number>> {
    const categoryNames = new Map(
      (await this.repo.listCategories()).map((c) => [c.id, c.name] as const),
    );
    const ids = await this.repo.listLiveProductIds();
    const counts = {} as Record<MarketCode, number>;
    for (const market of marketCodes) {
      const index = this.names.fresh(market);
      await this.client.indices.create({ index, body: productIndexBody() }, ADMIN);
      let count = 0;
      for (let i = 0; i < ids.length; i += CHUNK) {
        const products = await this.repo.hydrate(ids.slice(i, i + CHUNK), { liveOnly: true });
        const stocked = await this.inStock(products, market);
        const body = products.flatMap((p) => {
          const doc = toSearchDocument(
            p,
            market,
            categoryNames.get(p.categoryId),
            stocked.has(p.id),
          );
          return doc ? [{ index: { _index: index, _id: p.id } }, doc] : [];
        });
        if (body.length === 0) continue;
        const res = await this.client.bulk({ body, refresh: false });
        if (res.body.errors) {
          await this.client.indices.delete({ index }, ADMIN).catch(() => undefined);
          throw new Error(`Bulk indexing into ${index} reported errors`);
        }
        count += body.length / 2;
      }
      await this.client.indices.refresh({ index }, ADMIN);
      await this.swapAlias(market, index);
      counts[market] = count;
    }
    return counts;
  }

  /** Re-projects one product into every market index, or removes it where it no longer belongs. */
  async indexProduct(productId: string): Promise<void> {
    try {
      const [product] = await this.repo.hydrate([productId], { liveOnly: true });
      const category = product ? await this.repo.getCategoryById(product.categoryId) : null;
      for (const market of marketCodes) {
        const alias = this.names.alias(market);
        const stocked = product ? await this.inStock([product], market) : new Set<string>();
        const doc = product
          ? toSearchDocument(product, market, category?.name, stocked.has(product.id))
          : null;
        if (doc) {
          // require_alias: a missing alias is an error, never a stray index with the alias's name.
          await this.client.index({
            index: alias,
            id: productId,
            body: doc,
            refresh: 'wait_for',
            require_alias: true,
          });
        } else {
          await this.client.delete(
            { index: alias, id: productId, refresh: 'wait_for' },
            { ignore: [404] },
          );
        }
      }
    } catch (err) {
      this.log.error(`Could not index product ${productId}: ${(err as Error).message}`);
    }
  }

  private async swapAlias(market: MarketCode, index: string): Promise<void> {
    const alias = this.names.alias(market);
    const current = await this.client.indices.getAlias({ name: alias }, { ignore: [404] });
    const old = Object.keys(current.body ?? {}).filter((name) =>
      this.names.belongsTo(name, market),
    );
    await this.client.indices.updateAliases(
      {
        body: {
          actions: [
            ...old.map((name) => ({ remove: { index: name, alias } })),
            { add: { index, alias } },
          ],
        },
      },
      ADMIN,
    );
    for (const name of old) await this.client.indices.delete({ index: name }, ADMIN);
  }
}
