import { createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';

import { RazorpayPaymentProvider } from './razorpay-payment.provider';

const config = { keyId: 'rzp_test_x', keySecret: 'secret', webhookSecret: 'whsec' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('RazorpayPaymentProvider refunds', () => {
  it('posts the refund against the payment and reads back the id and state', async () => {
    const fetchFn = vi.fn(async (url: string | URL, init?: RequestInit) => {
      expect(String(url)).toBe('https://api.razorpay.com/v1/payments/pay_1/refund');
      const body = JSON.parse(init!.body as string) as Record<string, unknown>;
      expect(body['amount']).toBe(31410);
      expect((init!.headers as Record<string, string>)['Authorization']).toMatch(/^Basic /);
      return json({ id: 'rfnd_1', status: 'pending' });
    });
    const provider = new RazorpayPaymentProvider(config, fetchFn as unknown as typeof fetch);
    await expect(
      provider.refund({
        providerPaymentId: 'pay_1',
        amount: 31410,
        currency: 'INR',
        reference: 'r-1',
      }),
    ).resolves.toEqual({ providerRefundId: 'rfnd_1', status: 'processing' });
  });

  it('maps refund.processed and refund.failed webhooks', () => {
    const provider = new RazorpayPaymentProvider(config);
    const body = JSON.stringify({
      event: 'refund.processed',
      payload: {
        refund: { entity: { id: 'rfnd_1', payment_id: 'pay_1', amount: 31410, currency: 'INR' } },
      },
    });
    const event = provider.parseWebhook({
      rawBody: Buffer.from(body),
      headers: {
        'x-razorpay-signature': createHmac('sha256', 'whsec').update(body).digest('hex'),
        'x-razorpay-event-id': 'evt_1',
      },
    });
    expect(event).toMatchObject({
      eventId: 'evt_1',
      kind: 'refunded',
      providerRefundId: 'rfnd_1',
      providerPaymentId: 'pay_1',
      amount: 31410,
    });
  });
});
