import { randomInt } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { formatMoney } from '@kapda/catalog';

import { locationKey } from './courier.provider';
import type {
  Booking,
  BookingInput,
  CourierProvider,
  ServiceabilityAnswer,
  ServiceabilityQuery,
} from './courier.provider';
import { renderLabelPdf } from './label-pdf';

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
    const awb = `FAKE${Date.now().toString(36).toUpperCase()}${randomInt(1000, 9999)}`;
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
}
