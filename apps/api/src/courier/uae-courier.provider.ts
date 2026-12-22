import { createHmac } from 'node:crypto';

import { WebhookSignatureError, digestsMatch, headerValue, parseJsonBody } from '../common/webhook';
import type { WebhookRequest } from '../common/webhook';
import { SHIPMENT_STATUSES } from '../db/schema/shipments';
import type { ShipmentStatus } from '../db/schema/shipments';
import { locationKey } from './courier.provider';
import type {
  Booking,
  BookingInput,
  CourierProvider,
  ServiceabilityAnswer,
  ServiceabilityQuery,
  TrackingEvent,
} from './courier.provider';

export interface UaeCourierConfig {
  /** Base URL of the UAE courier aggregator's API. */
  url: string;
  apiKey: string;
  /** Shared secret for the HMAC-SHA256 over the raw tracking body, sent as x-signature. */
  webhookSecret: string;
}

/**
 * The UAE adapter. The partner is not chosen yet (docs/01-requirements.md), so this speaks a
 * small generic contract: GET {url}/serviceability?area= answering
 * { serviceable, cod, minDays, maxDays }, and POST {url}/shipments answering
 * { awb, courier, labelUrl }, DELETE {url}/shipments/{awb} to withdraw a booking. Tracking callbacks post { id, awb, status, location, at } signed with
 * HMAC-SHA256 in x-signature. Swap the mapping when the contract is signed.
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
        direction: input.direction,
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

  async cancel(awb: string): Promise<void> {
    const res = await this.fetchFn(new URL(`shipments/${encodeURIComponent(awb)}`, this.base()), {
      method: 'DELETE',
      headers: { 'x-api-key': this.config.apiKey },
    });
    if (!res.ok) throw new Error(`UAE courier answered ${res.status}`);
  }

  parseTracking(request: WebhookRequest): TrackingEvent {
    const expected = createHmac('sha256', this.config.webhookSecret)
      .update(request.rawBody)
      .digest('hex');
    if (!digestsMatch(expected, headerValue(request.headers, 'x-signature'))) {
      throw new WebhookSignatureError();
    }
    const body = parseJsonBody(request.rawBody) as {
      id?: string;
      awb?: string;
      status?: string;
      location?: string;
      at?: string;
    } | null;
    if (!body?.id || !body.awb) throw new WebhookSignatureError('Webhook body is incomplete');
    const status = (SHIPMENT_STATUSES as readonly string[]).includes(body.status ?? '')
      ? (body.status as ShipmentStatus)
      : 'ignored';
    return {
      eventId: body.id,
      awb: body.awb,
      status,
      location: body.location ?? null,
      at: body.at ? new Date(body.at) : new Date(),
      raw: body,
    };
  }

  private base(): string {
    return this.config.url.replace(/\/?$/, '/');
  }
}
