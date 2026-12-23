import type { MarketCode, MarketConfig } from './types.js';

const indianStates = [
  'Andaman and Nicobar Islands',
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chandigarh',
  'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Ladakh',
  'Lakshadweep',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
];

const emirates = [
  'Abu Dhabi',
  'Ajman',
  'Dubai',
  'Fujairah',
  'Ras Al Khaimah',
  'Sharjah',
  'Umm Al Quwain',
];

export const marketCodes: readonly MarketCode[] = ['IN', 'AE'];

/** Market rules. Moves to the `markets` table in T1.4; feature code reads these, never branches on the code. */
export const markets: Record<MarketCode, MarketConfig> = {
  IN: {
    code: 'IN',
    name: 'India',
    currency: 'INR',
    locale: 'en-IN',
    dialCode: '+91',
    address: {
      regionLabel: 'State',
      regions: indianStates,
      areaRequired: false,
      postalCode: { required: true, label: 'PIN code', pattern: '^[1-9][0-9]{5}$' },
    },
    taxKind: 'gst',
    // Apparel GST: 5% up to Rs 1,000 per piece, 12% above (docs/01-requirements.md 1.5: advisors to confirm).
    taxSlabs: [
      { upTo: 100000, rateBp: 500 },
      { upTo: null, rateBp: 1200 },
    ],
    deliveryFee: 4900,
    freeDeliveryThreshold: 49900,
    returnWindowDays: 7,
    codAvailable: true,
    // Rs 10,000: cash above that is refused by most courier COD programmes.
    codMaxOrderValue: 1_000_000,
    stockApprovalValue: 2_000_000,
    stockApprovalUnits: 25,
    // Andaman and Nicobar PINs (744xxx): couriers collect no cash there.
    codExcludedLocations: ['744'],
    // Indian financial year: 1 April to 31 March.
    financialYearStartMonth: 4,
    deliveryDays: { min: 3, max: 5 },
    defaultLocation: '560001 · Bengaluru',
  },
  AE: {
    code: 'AE',
    name: 'United Arab Emirates',
    currency: 'AED',
    locale: 'en-AE',
    dialCode: '+971',
    address: {
      regionLabel: 'Emirate',
      regions: emirates,
      areaRequired: true,
      postalCode: { required: false },
    },
    taxKind: 'vat',
    taxSlabs: [{ upTo: null, rateBp: 500 }],
    deliveryFee: 1500,
    freeDeliveryThreshold: 15000,
    returnWindowDays: 7,
    codAvailable: true,
    // AED 1,000 cap on cash collection.
    codMaxOrderValue: 100_000,
    stockApprovalValue: 100_000,
    stockApprovalUnits: 25,
    codExcludedLocations: [],
    financialYearStartMonth: 1,
    deliveryDays: { min: 2, max: 4 },
    defaultLocation: 'Dubai Marina · Dubai',
  },
};

export function isMarketCode(value: unknown): value is MarketCode {
  return typeof value === 'string' && (marketCodes as readonly string[]).includes(value);
}
