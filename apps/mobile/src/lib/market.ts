import { isMarketCode, markets } from '@kapda/catalog';
import type { MarketCode, MarketConfig } from '@kapda/catalog';

/** The market a build serves. Unknown or missing values mean India, like the web app. */
export function resolveMarket(raw: string | undefined): MarketCode {
  return isMarketCode(raw) ? raw : 'IN';
}

/** Baked in at build time from EXPO_PUBLIC_MARKET; feature code reads `market`, never the code. */
export const marketCode: MarketCode = resolveMarket(process.env['EXPO_PUBLIC_MARKET']);
export const market: MarketConfig = markets[marketCode];
