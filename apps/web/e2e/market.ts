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

/** A deliverable address shaped by the market's address rules (PIN and state, or emirate and area). */
export function addressFor() {
  const a = rules.address;
  const postal = a.postalCode.required
    ? { postalCode: '560001', postalLabel: a.postalCode.label }
    : {};
  return {
    name: 'Asha Rao',
    line1: '12 MG Road',
    area: a.areaRequired ? 'Al Barsha' : '',
    city: a.postalCode.required ? 'Bengaluru' : 'Dubai',
    region: a.regions.find((r) => r === 'Karnataka' || r === 'Dubai') ?? a.regions[0]!,
    regionLabel: a.regionLabel,
    ...postal,
  } as {
    name: string;
    line1: string;
    area: string;
    city: string;
    region: string;
    regionLabel: string;
    postalCode?: string;
    postalLabel?: string;
  };
}

/** A fresh, plausible national mobile number for the market, so OTP limits never bite. */
export function freshNationalPhone(): string {
  const tail = Date.now().toString();
  return market === 'AE' ? `50${tail.slice(-7)}` : `99${tail.slice(-8)}`;
}
