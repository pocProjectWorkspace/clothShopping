import { describe, expect, it } from 'vitest';

import { WebhookSignatureError } from '../common/webhook';
import { ShiprocketCourierProvider } from './shiprocket-courier.provider';

const provider = new ShiprocketCourierProvider({
  email: 'ops@kapda.in',
  password: 'p',
  pickupPostcode: '560001',
  pickupLocation: 'Primary',
  webhookToken: 'tok-123',
});

const webhook = (body: object, token = 'tok-123') => ({
  rawBody: Buffer.from(JSON.stringify(body)),
  headers: { 'x-api-key': token },
});

describe('ShiprocketCourierProvider.parseTracking', () => {
  it('maps Shiprocket statuses onto shipment statuses and keeps the latest scan', () => {
    const cases: [string, string][] = [
      ['PICKED UP', 'picked_up'],
      ['Shipped', 'in_transit'],
      ['IN TRANSIT', 'in_transit'],
      ['OUT FOR DELIVERY', 'out_for_delivery'],
      ['DELIVERED', 'delivered'],
      ['UNDELIVERED', 'failed'],
      ['RTO INITIATED', 'rto'],
      ['RTO DELIVERED', 'rto'],
    ];
    for (const [theirs, ours] of cases) {
      const event = provider.parseTracking(
        webhook({
          awb: 'AWB1',
          current_status: theirs,
          scans: [
            { date: '2026-12-22 09:00:00', location: 'BLR Hub', activity: 'Bagged' },
            { date: '2026-12-22 10:30:00', location: 'BLR Hub', activity: theirs },
          ],
        }),
      );
      expect(event).toMatchObject({ awb: 'AWB1', status: ours, location: 'BLR Hub' });
      expect(event.at.toISOString()).toBe('2026-12-22T05:00:00.000Z');
    }
  });

  it('ignores statuses it does not know, and gives each body its own event id', () => {
    const a = provider.parseTracking(webhook({ awb: 'AWB1', current_status: 'MANIFESTED' }));
    const b = provider.parseTracking(webhook({ awb: 'AWB1', current_status: 'PICKED UP' }));
    expect(a.status).toBe('ignored');
    expect(a.eventId).not.toBe(b.eventId);
  });

  it('refuses a wrong or missing token', () => {
    expect(() => provider.parseTracking(webhook({ awb: 'AWB1' }, 'nope'))).toThrow(
      WebhookSignatureError,
    );
    expect(() => provider.parseTracking({ rawBody: Buffer.from('{}'), headers: {} })).toThrow(
      WebhookSignatureError,
    );
  });
});
