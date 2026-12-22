import { createHash } from 'node:crypto';

import { WebhookSignatureError, headerValue, parseJsonBody, secretsMatch } from '../common/webhook';
import type { WebhookRequest } from '../common/webhook';
import type { ShipmentStatus } from '../db/schema/shipments';
import type {
  Booking,
  BookingInput,
  CourierProvider,
  ServiceabilityAnswer,
  ServiceabilityQuery,
  TrackingEvent,
} from './courier.provider';

export interface ShiprocketConfig {
  email: string;
  password: string;
  /** Postcode of the India warehouse the parcel leaves from. */
  pickupPostcode: string;
  /** Nickname of the pickup location registered in the Shiprocket panel. */
  pickupLocation: string;
  /** The token set on the webhook in the Shiprocket panel; it arrives as the x-api-key header. */
  webhookToken: string;
}

interface ShiprocketScan {
  date?: string;
  location?: string;
  activity?: string;
  'sr-status-label'?: string;
}

/** Shiprocket's status labels, upper-cased, to our shipment statuses. Anything else is ignored. */
const STATUS_MAP: Record<string, ShipmentStatus> = {
  'PICKED UP': 'picked_up',
  'PICKUP COMPLETE': 'picked_up',
  SHIPPED: 'in_transit',
  'IN TRANSIT': 'in_transit',
  'REACHED AT DESTINATION HUB': 'in_transit',
  'OUT FOR DELIVERY': 'out_for_delivery',
  DELIVERED: 'delivered',
  UNDELIVERED: 'failed',
  'DELIVERY DELAYED': 'failed',
  LOST: 'failed',
  DAMAGED: 'failed',
};

/** Scans run on India time (UTC+05:30) and come as "YYYY-MM-DD HH:mm:ss". */
export function parseShiprocketDate(value: string | undefined): Date | null {
  if (!value) return null;
  const d = new Date(value.replace(' ', 'T') + '+05:30');
  return Number.isNaN(d.getTime()) ? null : d;
}

export function mapShiprocketStatus(label: string | undefined): ShipmentStatus | 'ignored' {
  const upper = (label ?? '').trim().toUpperCase();
  if (upper.startsWith('RTO')) return 'rto';
  return STATUS_MAP[upper] ?? 'ignored';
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

  /**
   * Create the order (a return order for a reverse pickup), have Shiprocket assign a courier and
   * AWB, then fetch the label.
   */
  async book(input: BookingInput): Promise<Booking> {
    const a = input.shipTo;
    const created = await this.post<{ order_id?: number; shipment_id?: number }>(
      input.direction === 'return' ? '/orders/create/return' : '/orders/create/adhoc',
      {
        order_id: input.orderNumber,
        order_date: new Date().toISOString().slice(0, 19).replace('T', ' '),
        pickup_location: this.config.pickupLocation,
        billing_customer_name: a.name,
        billing_last_name: '',
        billing_address: a.line1,
        billing_address_2: [a.line2, a.landmark, a.area].filter(Boolean).join(', '),
        billing_city: a.city,
        billing_pincode: a.postalCode ?? '',
        billing_state: a.region,
        billing_country: 'India',
        billing_phone: a.phone.replace(/^\+91/, ''),
        shipping_is_billing: true,
        order_items: input.items.map((i) => ({
          name: i.title,
          sku: i.sku,
          units: i.quantity,
          selling_price: (i.unitPrice / 100).toFixed(2),
        })),
        payment_method: input.codAmount > 0 ? 'COD' : 'Prepaid',
        sub_total: (
          input.items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0) / 100
        ).toFixed(2),
        length: 30,
        breadth: 25,
        height: 5,
        weight: Math.max(0.1, input.weightGrams / 1000),
      },
    );
    if (!created.shipment_id) throw new Error('Shiprocket created no shipment');
    const assigned = await this.post<{
      response?: { data?: { awb_code?: string; courier_name?: string } };
    }>('/courier/assign/awb', { shipment_id: created.shipment_id });
    const awb = assigned.response?.data?.awb_code;
    if (!awb) throw new Error('Shiprocket assigned no AWB');
    const label = await this.post<{ label_url?: string }>('/courier/generate/label', {
      shipment_id: [created.shipment_id],
    });
    return {
      awb,
      courier: assigned.response?.data?.courier_name ?? this.name,
      label: label.label_url ? { url: label.label_url } : null,
      etaDays: null,
    };
  }

  async cancel(awb: string): Promise<void> {
    await this.post('/orders/cancel/shipment/awbs', { awbs: [awb] });
  }

  /**
   * Tracking callbacks: Shiprocket posts the shipment's current status with its scan history and
   * sends the panel's token in x-api-key. There is no event id, so the body's digest serves.
   */
  parseTracking(request: WebhookRequest): TrackingEvent {
    if (!secretsMatch(this.config.webhookToken, headerValue(request.headers, 'x-api-key'))) {
      throw new WebhookSignatureError('Shiprocket webhook token did not match');
    }
    const body = parseJsonBody(request.rawBody) as {
      awb?: string | number;
      current_status?: string;
      scans?: ShiprocketScan[];
    } | null;
    if (!body?.awb) throw new WebhookSignatureError('Webhook body is incomplete');
    const latest = [...(body.scans ?? [])]
      .map((s) => ({ scan: s, at: parseShiprocketDate(s.date) }))
      .filter((s): s is { scan: ShiprocketScan; at: Date } => s.at !== null)
      .sort((a, b) => b.at.getTime() - a.at.getTime())[0];
    return {
      eventId: createHash('sha256').update(request.rawBody).digest('hex'),
      awb: String(body.awb),
      status: mapShiprocketStatus(body.current_status),
      location: latest?.scan.location ?? null,
      at: latest?.at ?? new Date(),
      raw: body,
    };
  }

  private async post<T>(path: string, body: unknown): Promise<T> {
    let res = await this.fetchFn(`${BASE}${path}`, {
      method: 'POST',
      headers: { ...(await this.authHeaders()), 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.status === 401) {
      this.token = null;
      res = await this.fetchFn(`${BASE}${path}`, {
        method: 'POST',
        headers: { ...(await this.authHeaders()), 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    }
    if (!res.ok) throw new Error(`Shiprocket ${path} answered ${res.status}`);
    return (await res.json()) as T;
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
