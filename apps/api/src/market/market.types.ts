import { isMarketCode } from '@kapda/catalog';
import type { Currency, MarketCode } from '@kapda/catalog';

import type { MarketRow } from '../db/schema';

/** A markets row with its code and currency narrowed to the shared domain types. */
export interface MarketRecord extends Omit<MarketRow, 'code' | 'currency'> {
  code: MarketCode;
  currency: Currency;
}

export function toMarketRecord(row: MarketRow): MarketRecord {
  const code = row.code.trim();
  const currency = row.currency.trim();
  if (!isMarketCode(code)) throw new Error(`markets row has unknown code "${code}"`);
  if (currency !== 'INR' && currency !== 'AED') {
    throw new Error(`markets row ${code} has unsupported currency "${currency}"`);
  }
  return { ...row, code, currency };
}
