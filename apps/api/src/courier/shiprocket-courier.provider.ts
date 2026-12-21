import type {
  CourierProvider,
  ServiceabilityAnswer,
  ServiceabilityQuery,
} from './courier.provider';

export interface ShiprocketConfig {
  email: string;
  password: string;
  /** Postcode of the India warehouse the parcel leaves from. */
  pickupPostcode: string;
}

interface CourierCompany {
  courier_name?: string;
  cod?: number | string;
  estimated_delivery_days?: string | number;
}

const BASE = 'https://apiv2.shiprocket.in/v1/external';
/** Shiprocket tokens last ten days; renew well before that. */
const TOKEN_TTL_MS = 8 * 24 * 60 * 60 * 1000;

/** Shiprocket, the India adapter. https://apidocs.shiprocket.in */
export class ShiprocketCourierProvider implements CourierProvider {
  readonly name = 'shiprocket';
  private token: { value: string; at: number } | null = null;

  constructor(
    private readonly config: ShiprocketConfig,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async checkServiceability(query: ServiceabilityQuery): Promise<ServiceabilityAnswer> {
    if (!('postal' in query.location)) {
      throw new Error('Shiprocket serviceability needs a postal code');
    }
    const url = new URL(`${BASE}/courier/serviceability/`);
    url.searchParams.set('pickup_postcode', this.config.pickupPostcode);
    url.searchParams.set('delivery_postcode', query.location.postal);
    url.searchParams.set('cod', '1');
    url.searchParams.set('weight', '0.5');

    let res = await this.fetchFn(url, { headers: await this.authHeaders() });
    if (res.status === 401) {
      this.token = null;
      res = await this.fetchFn(url, { headers: await this.authHeaders() });
    }
    // Shiprocket answers 404 with an empty list for pincodes it does not serve.
    if (!res.ok && res.status !== 404) throw new Error(`Shiprocket answered ${res.status}`);
    const data = (await res.json().catch(() => ({}))) as {
      data?: { available_courier_companies?: CourierCompany[] };
    };
    const companies = data.data?.available_courier_companies ?? [];
    if (companies.length === 0) {
      return { serviceable: false, codAvailable: false, etaDays: null, courier: this.name };
    }
    const days = companies
      .map((c) => Number.parseInt(String(c.estimated_delivery_days ?? ''), 10))
      .filter((n) => Number.isFinite(n) && n > 0);
    return {
      serviceable: true,
      codAvailable: companies.some((c) => Number(c.cod) === 1),
      etaDays:
        days.length > 0
          ? { min: Math.min(...days), max: Math.max(...days) }
          : query.fallbackEtaDays,
      courier: this.name,
    };
  }

  private async authHeaders(): Promise<Record<string, string>> {
    if (!this.token || Date.now() - this.token.at > TOKEN_TTL_MS) {
      const res = await this.fetchFn(`${BASE}/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: this.config.email, password: this.config.password }),
      });
      if (!res.ok) throw new Error(`Shiprocket login answered ${res.status}`);
      const body = (await res.json()) as { token?: string };
      if (!body.token) throw new Error('Shiprocket login returned no token');
      this.token = { value: body.token, at: Date.now() };
    }
    return { authorization: `Bearer ${this.token.value}` };
  }
}
