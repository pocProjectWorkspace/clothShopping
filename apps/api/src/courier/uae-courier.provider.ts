import { locationKey } from './courier.provider';
import type {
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
 * { serviceable, cod, minDays, maxDays }. Swap the mapping when the contract is signed.
 */
export class UaeCourierProvider implements CourierProvider {
  readonly name = 'uae-courier';

  constructor(
    private readonly config: UaeCourierConfig,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async checkServiceability(query: ServiceabilityQuery): Promise<ServiceabilityAnswer> {
    const url = new URL('serviceability', this.config.url.replace(/\/?$/, '/'));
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
}
