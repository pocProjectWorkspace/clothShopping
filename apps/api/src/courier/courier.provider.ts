import type { Currency, MarketCode } from '@kapda/catalog';

/** Where the parcel goes: a postal code where the market uses them, else a region (emirate). */
export type DeliveryLocation = { postal: string } | { region: string };

export interface ServiceabilityQuery {
  market: MarketCode;
  location: DeliveryLocation;
  /** The market's published lead time, used when the courier gives none. */
  fallbackEtaDays: { min: number; max: number };
}

export interface ServiceabilityAnswer {
  serviceable: boolean;
  codAvailable: boolean;
  etaDays: { min: number; max: number } | null;
  courier: string;
}

export interface BookingAddress {
  name: string;
  phone: string;
  line1: string;
  line2?: string | null;
  landmark?: string | null;
  area?: string | null;
  city: string;
  region: string;
  postalCode?: string | null;
}

export interface BookingInput {
  orderId: string;
  orderNumber: string;
  market: MarketCode;
  currency: Currency;
  /** Cash to collect at the door in minor units; 0 for a prepaid parcel. */
  codAmount: number;
  shipTo: BookingAddress;
  items: { title: string; sku: string; quantity: number; unitPrice: number }[];
  weightGrams: number;
}

export interface Booking {
  awb: string;
  courier: string;
  /** The courier's label as bytes, or a URL to download it from; null when the courier has none. */
  label: { pdf: Buffer } | { url: string } | null;
  /** The courier's own promise, if it gave one. */
  etaDays: number | null;
}

/** One adapter per market (Shiprocket in India, the UAE courier) plus a fake for tests and dev. */
export interface CourierProvider {
  readonly name: string;
  checkServiceability(query: ServiceabilityQuery): Promise<ServiceabilityAnswer>;
  /** Books the parcel for pickup and returns the air waybill (FUL-1). */
  book(input: BookingInput): Promise<Booking>;
}

export interface CourierProviders {
  for(market: MarketCode): CourierProvider;
}

export const COURIER_PROVIDERS = Symbol('CourierProviders');

export function locationKey(location: DeliveryLocation): string {
  return 'postal' in location ? location.postal : location.region;
}
