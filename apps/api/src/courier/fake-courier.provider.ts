import { createHmac, randomInt } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { formatMoney } from '@kapda/catalog';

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
import { renderLabelPdf } from './label-pdf';

/** Not a secret: the fake only runs in tests and local development. */
export const FAKE_COURIER_WEBHOOK_SECRET = 'fake-courier-webhook-secret';

/** Signs a fake tracking callback the way the fake courier expects (tests and the dev route use it). */
export function signFakeCourierWebhook(rawBody: string): string {
  return createHmac('sha256', FAKE_COURIER_WEBHOOK_SECRET).update(rawBody).digest('hex');
}

/**
 * Deterministic stand-in for tests and local development: a location key ending in 000 is not
 * served, one ending in 9 has no COD, everything else ships in the market's lead time. Booking
 * hands out a FAKE air waybill and renders its own label.
 */
@Injectable()
export class FakeCourierProvider implements CourierProvider {
  readonly name = 'fake';
  readonly calls: ServiceabilityQuery[] = [];
  readonly bookings: BookingInput[] = [];
  readonly cancellations: string[] = [];

  async checkServiceability(query: ServiceabilityQuery): Promise<ServiceabilityAnswer> {
    this.calls.push(query);
    const key = locationKey(query.location);
    if (key.endsWith('000')) {
      return { serviceable: false, codAvailable: false, etaDays: null, courier: this.name };
    }
    return {
      serviceable: true,
      codAvailable: !key.endsWith('9'),
      etaDays: query.fallbackEtaDays,
      courier: this.name,
    };
  }

  async book(input: BookingInput): Promise<Booking> {
    this.bookings.push(input);
    const awb = `${input.direction === 'return' ? 'FAKER' : 'FAKE'}${Date.now()
      .toString(36)
      .toUpperCase()}${randomInt(1000, 9999)}`;
    const a = input.shipTo;
    const pdf = await renderLabelPdf({
      awb,
      courier: this.name,
      orderNumber: input.orderNumber,
      paymentLine:
        input.codAmount > 0 ? `COD ${formatMoney(input.codAmount, input.currency)}` : 'PREPAID',
      shipTo: {
        name: a.name,
        lines: [a.line1, a.line2, a.area, `${a.city}, ${a.region} ${a.postalCode ?? ''}`].filter(
          (s): s is string => typeof s === 'string' && s.trim().length > 0,
        ),
        phone: a.phone,
      },
      shipFrom: `kapda ${input.market} warehouse`,
      items: input.items.reduce((n, i) => n + i.quantity, 0),
    });
    return { awb, courier: this.name, label: { pdf }, etaDays: null };
  }

  async cancel(awb: string): Promise<void> {
    this.cancellations.push(awb);
  }

  /** Body: { id, awb, status, location?, at? } with one of our own shipment statuses. */
  parseTracking(request: WebhookRequest): TrackingEvent {
    const expected = signFakeCourierWebhook(request.rawBody.toString('utf8'));
    if (!digestsMatch(expected, headerValue(request.headers, 'x-fake-signature'))) {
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
}
