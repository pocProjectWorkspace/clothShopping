import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable } from '@nestjs/common';

import type { MarketRecord } from './market.types';

/**
 * Holds the market for the current request. Set once by MarketMiddleware and read anywhere
 * below it (services, repositories) without threading it through every call.
 */
@Injectable()
export class MarketContext {
  private readonly storage = new AsyncLocalStorage<MarketRecord>();

  run<T>(market: MarketRecord, fn: () => T): T {
    return this.storage.run(market, fn);
  }

  /** The current request's market. Throws outside a request or before the middleware ran. */
  get current(): MarketRecord {
    const market = this.storage.getStore();
    if (!market) throw new Error('MarketContext read outside a market-resolved request');
    return market;
  }

  get maybe(): MarketRecord | undefined {
    return this.storage.getStore();
  }
}
