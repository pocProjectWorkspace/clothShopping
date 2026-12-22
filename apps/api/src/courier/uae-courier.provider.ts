import { locationKey } from './courier.provider';
import type {
  Booking,
  BookingInput,
  CourierProvider,
  ServiceabilityAnswer,
  ServiceabilityQuery,
} from './courier.provider';

export interface UaeCourierConfig {
  /** Base URL of the UAE courier aggregator's API. */
  url: string;
  apiKey: string;
}

/**
 * The UAE adapter. The partner is not chosen yet (docs/01-requirements.md), so this speaks a
 * small generic contract: GET {url}/serviceability?area= answering
 * { serviceable, cod, minDays, maxDays }, and POST {url}/shipments answering
 * { awb, courier, labelUrl }. Swap the mapping when the contract is signed.
 */
export class UaeCourierProvider implements CourierProvider {
  readonly name = 'uae-courier';

  constructor(
    private readonly config: UaeCourierConfig,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async checkServiceability(query: ServiceabilityQuery): Promise<ServiceabilityAnswer> {
    const url = new URL('serviceability', this.base());
    url.searchParams.set('area', locationKey(query.location));
    const res = await this.fetchFn(url, { headers: { 'x-api-key': this.config.apiKey } });
    if (!res.ok) throw new Error(`UAE courier answered ${res.status}`);
    const body = (await res.json()) as {
      serviceable?: boolean;
      cod?: boolean;
      minDays?: number;
      maxDays?: number;
    };
    if (!body.serviceable) {
      return { serviceable: false, codAvailable: false, etaDays: null, courier: this.name };
    }
    const etaDays =
      body.minDays && body.maxDays
        ? { min: body.minDays, max: body.maxDays }
        : query.fallbackEtaDays;
    return { serviceable: true, codAvailable: body.cod === true, etaDays, courier: this.name };
  }

  async book(input: BookingInput): Promise<Booking> {
    const res = await this.fetchFn(new URL('shipments', this.base()), {
      method: 'POST',
      headers: { 'x-api-key': this.config.apiKey, 'content-type': 'application/json' },
      body: JSON.stringify({
        reference: input.orderNumber,
        cod: input.codAmount > 0 ? { amount: input.codAmount, currency: input.currency } : null,
        consignee: input.shipTo,
        pieces: input.items.map((i) => ({ description: i.title, quantity: i.quantity })),
        weightGrams: input.weightGrams,
      }),
    });
    if (!res.ok) throw new Error(`UAE courier answered ${res.status}`);
    const body = (await res.json()) as { awb?: string; courier?: string; labelUrl?: string };
    if (!body.awb) throw new Error('UAE courier returned no AWB');
    return {
      awb: body.awb,
      courier: body.courier ?? this.name,
      label: body.labelUrl ? { url: body.labelUrl } : null,
      etaDays: null,
    };
  }

  private base(): string {
    return this.config.url.replace(/\/?$/, '/');
  }
}
