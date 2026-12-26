export type MarketCode = 'IN' | 'AE';
export type Currency = 'INR' | 'AED';

/** Money is always an integer in minor units (paise or fils) with its currency. */
export interface Money {
  amount: number;
  currency: Currency;
}

/** A tax slab: the rate (basis points) for unit prices up to `upTo` inclusive; null means no ceiling. */
export interface TaxSlab {
  upTo: number | null;
  rateBp: number;
}

/** How a delivery address is validated in a market. Read from the market record, never from code branches. */
export interface AddressRules {
  /** 'State' in India, 'Emirate' in the UAE. */
  regionLabel: string;
  /** Allowed values for `region`. */
  regions: string[];
  /** Whether `area` (locality) is mandatory. */
  areaRequired: boolean;
  /** Postal code rule; `required: false` means the field is not used in this market. */
  postalCode: { required: true; label: string; pattern: string } | { required: false };
}

/** Ways to pay online that a market's gateway offers; shown as copy, the gateway's own sheet decides. */
export type OnlinePaymentMethod =
  'upi' | 'cards' | 'netbanking' | 'wallets' | 'emi' | 'apple_pay' | 'google_pay';

export interface MarketConfig {
  code: MarketCode;
  name: string;
  currency: Currency;
  /** BCP 47 locale used for number grouping. */
  locale: string;
  /** International dialing prefix used to turn a national phone number into E.164. */
  dialCode: string;
  address: AddressRules;
  taxKind: 'gst' | 'vat';
  /** Ordered slabs, lowest ceiling first. To be confirmed by the client's tax advisors. */
  taxSlabs: TaxSlab[];
  /** Flat delivery fee in minor units, waived at or above the threshold. */
  deliveryFee: number;
  freeDeliveryThreshold: number;
  returnWindowDays: number;
  codAvailable: boolean;
  /** Largest order total (minor units) collectable at the door; null means no cap. */
  codMaxOrderValue: number | null;
  /** Stock adjustments worth at least this (|units| × average cost, minor units) need a second approver; 0 disables. */
  stockApprovalValue: number;
  /** Stock adjustments of at least this many units need a second approver; 0 disables. */
  stockApprovalUnits: number;
  /** Postal prefixes or region/area names where cash on delivery is switched off. */
  codExcludedLocations: string[];
  /** Month (1..12) the financial year starts in; invoices are numbered per year. */
  financialYearStartMonth: number;
  /** Promised delivery window shown on the product page. */
  deliveryDays: { min: number; max: number };
  /** Shown in the header before the shopper sets a delivery location. */
  defaultLocation: string;
  /** What the market's payment gateway offers online, in display order. */
  onlinePaymentMethods: OnlinePaymentMethod[];
}

export interface SizeChart {
  unit: 'cm';
  columns: string[];
  rows: { size: string; values: number[] }[];
}

export interface Category {
  id: string;
  slug: string;
  name: string;
  position: number;
  image: string;
  /** Attribute names that drive filters for this category. */
  attributeSet: string[];
  sizes: string[];
  sizeChart?: SizeChart;
}

/** One rendition of an image: format and pixel width, with its delivery URL. */
export interface MediaSource {
  format: 'avif' | 'webp';
  width: number;
  src: string;
}

export interface MediaItem {
  /** The URL to use when no `sources` fit; the largest WebP rendition for processed images. */
  src: string;
  alt: string;
  /** Resized renditions for `<picture>`; absent for demo assets. */
  sources?: MediaSource[];
}

export interface VariantPrice {
  amount: number;
  mrp: number;
}

export interface Variant {
  id: string;
  sku: string;
  size: string;
  colour: string;
  weightG: number;
  prices: Record<MarketCode, VariantPrice>;
}

export interface ProductMarket {
  active: boolean;
  codAvailable: boolean;
  freeDelivery: boolean;
}

export interface Product {
  id: string;
  slug: string;
  title: string;
  description: string;
  categoryId: string;
  categorySlug: string;
  attributes: Record<string, string>;
  rating: number;
  ratingCount: number;
  /** Share of reviewers who said the fit is true to size, 0 to 100. */
  trueToSizePct: number;
  media: MediaItem[];
  variants: Variant[];
  markets: Record<MarketCode, ProductMarket>;
  createdAt: string;
}

export interface CouponRule {
  code: string;
  kind: 'flat' | 'percent';
  /** Minor units for flat coupons, whole percent for percent coupons. */
  value: number;
  minOrder: number;
  maxDiscount?: number;
}

export interface Banner {
  id: string;
  eyebrow: string;
  title: string;
  cta: string;
  href: string;
}
