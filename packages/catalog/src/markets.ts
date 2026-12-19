import type { MarketCode, MarketConfig } from './types.js';

export const marketCodes: readonly MarketCode[] = ['IN', 'AE'];

/** Market rules. Moves to the `markets` table in T1.4; feature code reads these, never branches on the code. */
export const markets: Record<MarketCode, MarketConfig> = {
  IN: {
    code: 'IN',
    name: 'India',
    currency: 'INR',
    locale: 'en-IN',
    taxKind: 'gst',
    deliveryFee: 4900,
    freeDeliveryThreshold: 49900,
    returnWindowDays: 7,
    codAvailable: true,
    deliveryDays: { min: 3, max: 5 },
    defaultLocation: '560001 · Bengaluru',
  },
  AE: {
    code: 'AE',
    name: 'United Arab Emirates',
    currency: 'AED',
    locale: 'en-AE',
    taxKind: 'vat',
    deliveryFee: 1500,
    freeDeliveryThreshold: 15000,
    returnWindowDays: 7,
    codAvailable: true,
    deliveryDays: { min: 2, max: 4 },
    defaultLocation: 'Dubai Marina · Dubai',
  },
};

export function isMarketCode(value: unknown): value is MarketCode {
  return typeof value === 'string' && (marketCodes as readonly string[]).includes(value);
}
