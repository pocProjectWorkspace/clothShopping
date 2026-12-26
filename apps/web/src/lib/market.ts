import { isMarketCode, marketCodes, markets } from '@kapda/catalog';
import type { MarketCode, MarketConfig } from '@kapda/catalog';

const raw = process.env['NEXT_PUBLIC_MARKET'];

/** The market this deployment serves. Feature code reads `market`, never branches on the code. */
export const marketCode: MarketCode = isMarketCode(raw) ? raw : 'IN';
export const market: MarketConfig = markets[marketCode];

/**
 * Where each market's site lives, for the market switch (docs/03: the market is set by the
 * domain and switched in the header). Baked in at build time like NEXT_PUBLIC_MARKET.
 */
export const siteUrls: Record<MarketCode, string> = {
  IN: (process.env['NEXT_PUBLIC_SITE_URL_IN'] ?? 'http://localhost:3000').replace(/\/$/, ''),
  AE: (process.env['NEXT_PUBLIC_SITE_URL_AE'] ?? 'http://localhost:3001').replace(/\/$/, ''),
};

/** Every market but this one, in the shared order. */
export const otherMarkets: MarketConfig[] = marketCodes
  .filter((code) => code !== marketCode)
  .map((code) => markets[code]);
