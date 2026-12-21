import {
  demoCoupons,
  demoProducts,
  formatMoney,
  isMarketCode,
  markets,
  priceBag,
} from '@kapda/catalog';
import type { MarketCode, Product } from '@kapda/catalog';

/**
 * The market the web app under test was built for (NEXT_PUBLIC_MARKET at build time). Expected
 * prices and totals are computed from the shared rules, so the same spec runs for IN and AE.
 */
const raw = process.env['NEXT_PUBLIC_MARKET'];
export const market: MarketCode = isMarketCode(raw) ? raw : 'IN';
export const rules = markets[market];
export const coupon = demoCoupons[market][0]!;

export const money = (amount: number) => formatMoney(amount, rules.currency);

export function product(slug: string): Product {
  const found = demoProducts.find((p) => p.slug === slug);
  if (!found) throw new Error(`No demo product ${slug}`);
  return found;
}

export function variant(slug: string, size: string) {
  const v = product(slug).variants.find((x) => x.size === size);
  if (!v) throw new Error(`No ${size} variant of ${slug}`);
  return { ...v, amount: v.prices[market].amount, mrp: v.prices[market].mrp };
}

/** Totals for a bag of lines with the market's first demo coupon applied. */
export function expectedTotals(items: { slug: string; size: string; quantity?: number }[]) {
  const lines = items.map(({ slug, size, quantity = 1 }) => {
    const v = variant(slug, size);
    return { unitPrice: v.amount, unitMrp: v.mrp, quantity };
  });
  return priceBag({ lines, market: rules, coupon });
}

/** A fresh, plausible national mobile number for the market, so OTP limits never bite. */
export function freshNationalPhone(): string {
  const tail = Date.now().toString();
  return market === 'AE' ? `50${tail.slice(-7)}` : `99${tail.slice(-8)}`;
}
