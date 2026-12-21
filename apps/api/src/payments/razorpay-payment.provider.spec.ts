import { createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';

import { WebhookSignatureError } from './payment.provider';
import { RazorpayPaymentProvider } from './razorpay-payment.provider';

const config = { keyId: 'rzp_test_key', keySecret: 'secret', webhookSecret: 'whsec' };

function razorpayEvent(event: string, entity: Record<string, unknown>) {
  return JSON.stringify({ event, payload: { payment: { entity } } });
}

const sign = (raw: string) => createHmac('sha256', config.webhookSecret).update(raw).digest('hex');

describe('RazorpayPaymentProvider', () => {
  it('creates a Razorpay order with basic auth and returns what Checkout.js needs', async () => {
    const fetchFn = vi.fn(
      async () =>
        new Response(JSON.stringify({ id: 'order_123', amount: 149900, currency: 'INR' }), {
          status: 200,
        }),
    );
    const provider = new RazorpayPaymentProvider(config, fetchFn as unknown as typeof fetch);
    const created = await provider.createPayment({
      orderId: 'o-1',
      orderNumber: 'IN-0000001',
      amount: 149900,
      currency: 'INR',
    });
    expect(created).toEqual({
      providerOrderId: 'order_123',
      client: { keyId: 'rzp_test_key', razorpayOrderId: 'order_123' },
    });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.razorpay.com/v1/orders');
    expect((init.headers as Record<string, string>)['Authorization']).toBe(
      `Basic ${Buffer.from('rzp_test_key:secret').toString('base64')}`,
    );
    expect(JSON.parse(init.body as string)).toMatchObject({
      amount: 149900,
      currency: 'INR',
      receipt: 'IN-0000001',
    });
  });

  it('accepts a correctly signed capture and maps its fields', () => {
    const provider = new RazorpayPaymentProvider(config);
    const raw = razorpayEvent('payment.captured', {
      id: 'pay_1',
      order_id: 'order_123',
      amount: 149900,
      currency: 'INR',
      method: 'upi',
    });
    const event = provider.parseWebhook({
      rawBody: Buffer.from(raw),
      headers: { 'x-razorpay-signature': sign(raw), 'x-razorpay-event-id': 'evt_1' },
    });
    expect(event).toMatchObject({
      kind: 'captured',
      eventId: 'evt_1',
      providerOrderId: 'order_123',
      providerPaymentId: 'pay_1',
      amount: 149900,
      currency: 'INR',
      method: 'upi',
    });
  });

  it('rejects a tampered body or a missing signature', () => {
    const provider = new RazorpayPaymentProvider(config);
    const raw = razorpayEvent('payment.captured', { id: 'pay_1', order_id: 'o', amount: 1 });
    const signature = sign(raw);
    const tampered = raw.replace('"amount":1', '"amount":2');
    expect(() =>
      provider.parseWebhook({
        rawBody: Buffer.from(tampered),
        headers: { 'x-razorpay-signature': signature },
      }),
    ).toThrow(WebhookSignatureError);
    expect(() => provider.parseWebhook({ rawBody: Buffer.from(raw), headers: {} })).toThrow(
      WebhookSignatureError,
    );
  });

  it('maps payment.failed to failed and anything else to ignored', () => {
    const provider = new RazorpayPaymentProvider(config);
    const failed = razorpayEvent('payment.failed', {
      id: 'pay_2',
      order_id: 'order_1',
      amount: 5,
      currency: 'INR',
    });
    expect(
      provider.parseWebhook({
        rawBody: Buffer.from(failed),
        headers: { 'x-razorpay-signature': sign(failed) },
      }).kind,
    ).toBe('failed');
    const other = JSON.stringify({ event: 'refund.processed', payload: {} });
    expect(
      provider.parseWebhook({
        rawBody: Buffer.from(other),
        headers: { 'x-razorpay-signature': sign(other) },
      }).kind,
    ).toBe('ignored');
  });
});
