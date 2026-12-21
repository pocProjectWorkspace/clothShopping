import type { MarketCode } from '@kapda/catalog';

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

/** One adapter per market (Shiprocket in India, the UAE courier) plus a fake for tests and dev. */
export interface CourierProvider {
  readonly name: string;
  checkServiceability(query: ServiceabilityQuery): Promise<ServiceabilityAnswer>;
}

export interface CourierProviders {
  for(market: MarketCode): CourierProvider;
}

export const COURIER_PROVIDERS = Symbol('CourierProviders');

export function locationKey(location: DeliveryLocation): string {
  return 'postal' in location ? location.postal : location.region;
}
