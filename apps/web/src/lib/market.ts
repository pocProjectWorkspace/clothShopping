import { isMarketCode, markets } from '@kapda/catalog';
import type { MarketCode, MarketConfig } from '@kapda/catalog';

const raw = process.env['NEXT_PUBLIC_MARKET'];

/** The market this deployment serves. Feature code reads `market`, never branches on the code. */
export const marketCode: MarketCode = isMarketCode(raw) ? raw : 'IN';
export const market: MarketConfig = markets[marketCode];
