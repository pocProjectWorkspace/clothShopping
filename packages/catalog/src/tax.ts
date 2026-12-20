import type { Currency, TaxSlab } from './types.js';

export interface TaxSplit {
  /** Amount before tax, in minor units. */
  taxable: number;
  /** Tax in minor units. taxable + tax equals the inclusive amount. */
  tax: number;
}

function assertAmount(amount: number): void {
  if (!Number.isInteger(amount) || amount < 0) {
    throw new RangeError(`Amount must be a non-negative integer in minor units, got ${amount}`);
  }
}

function assertRate(rateBp: number): void {
  if (!Number.isInteger(rateBp) || rateBp < 0 || rateBp > 10000) {
    throw new RangeError(`Tax rate must be whole basis points between 0 and 10000, got ${rateBp}`);
  }
}

/**
 * Splits a tax-inclusive amount into taxable and tax. Both markets show inclusive prices
 * (GST-inclusive MRP in India, VAT-inclusive in the UAE). Rounds half up on the minor unit.
 */
export function splitInclusive(amountInclusive: number, rateBp: number): TaxSplit {
  assertAmount(amountInclusive);
  assertRate(rateBp);
  const tax = Math.round((amountInclusive * rateBp) / (10000 + rateBp));
  return { taxable: amountInclusive - tax, tax };
}

/** Tax to add on top of an exclusive amount, rounded half up on the minor unit. */
export function taxOnExclusive(amountExclusive: number, rateBp: number): number {
  assertAmount(amountExclusive);
  assertRate(rateBp);
  return Math.round((amountExclusive * rateBp) / 10000);
}

/** The rate for one unit at its inclusive selling price, from the market's slabs. */
export function taxRateBp(
  market: { taxSlabs: readonly TaxSlab[] },
  unitPriceInclusive: number,
): number {
  assertAmount(unitPriceInclusive);
  for (const slab of market.taxSlabs) {
    if (slab.upTo === null || unitPriceInclusive <= slab.upTo) return slab.rateBp;
  }
  const last = market.taxSlabs[market.taxSlabs.length - 1];
  if (!last) throw new Error('Market has no tax slabs');
  return last.rateBp;
}

export interface TaxLineInput {
  unitPrice: number;
  quantity: number;
}

export interface TaxLine {
  rateBp: number;
  taxable: number;
  tax: number;
}

export interface TaxTotals {
  currency: Currency;
  lines: TaxLine[];
  taxTotal: number;
}

/** Tax per line (rate chosen per unit price, applied to the line total) and the order total. */
export function taxTotal(
  lines: readonly TaxLineInput[],
  market: { currency: Currency; taxSlabs: readonly TaxSlab[] },
): TaxTotals {
  const out: TaxLine[] = lines.map((line) => {
    const rateBp = taxRateBp(market, line.unitPrice);
    const split = splitInclusive(line.unitPrice * line.quantity, rateBp);
    return { rateBp, ...split };
  });
  return {
    currency: market.currency,
    lines: out,
    taxTotal: out.reduce((sum, l) => sum + l.tax, 0),
  };
}
