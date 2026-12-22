import type { Currency, MarketCode } from '@kapda/catalog';

import type { WebhookRequest } from '../common/webhook';
import type { ShipmentStatus } from '../db/schema/shipments';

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
  /** forward: warehouse to shopper; return: a reverse pickup from the shopper back to the warehouse. */
  direction: 'forward' | 'return';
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

/** A verified courier scan, reduced to what the shipment needs to know. */
export interface TrackingEvent {
  /** Unique per callback, so a redelivered webhook is a no-op. */
  eventId: string;
  awb: string;
  /** `ignored` for scans that do not change our status (manifested, bagged, ...). */
  status: ShipmentStatus | 'ignored';
  location: string | null;
  at: Date;
  raw: unknown;
}

/** One adapter per market (Shiprocket in India, the UAE courier) plus a fake for tests and dev. */
export interface CourierProvider {
  readonly name: string;
  checkServiceability(query: ServiceabilityQuery): Promise<ServiceabilityAnswer>;
  /** Books the parcel for pickup and returns the air waybill (FUL-1). */
  book(input: BookingInput): Promise<Booking>;
  /** Verifies a tracking callback and maps it. Throws WebhookSignatureError when it does not verify. */
  parseTracking(request: WebhookRequest): TrackingEvent;
  /** Withdraws a booking the courier has not picked up yet. Throws when the courier refuses. */
  cancel(awb: string): Promise<void>;
}

export interface CourierProviders {
  for(market: MarketCode): CourierProvider;
  /** The adapter a webhook URL names, or null when none is configured under that name. */
  byName(name: string): CourierProvider | null;
}

export const COURIER_PROVIDERS = Symbol('CourierProviders');

export function locationKey(location: DeliveryLocation): string {
  return 'postal' in location ? location.postal : location.region;
}
