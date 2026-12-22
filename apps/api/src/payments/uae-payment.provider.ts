import { createHmac } from 'node:crypto';
import { z } from 'zod';

import {
  digestsMatch,
  headerValue,
  parseJsonBody,
  WebhookSignatureError,
} from './payment.provider';
import type {
  CreatePaymentInput,
  CreatedPayment,
  PaymentEvent,
  PaymentProvider,
  RefundInput,
  RefundResult,
  WebhookRequest,
} from './payment.provider';

export interface UaeGatewayConfig {
  url: string;
  apiKey: string;
  webhookSecret: string;
}

const GatewayEventSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  payment: z
    .object({
      id: z.string().min(1),
      orderId: z.string().min(1),
      amount: z.number().int(),
      currency: z.string().min(3).max(3),
      method: z.string().nullable().optional(),
    })
    .optional(),
  refund: z
    .object({
      id: z.string().min(1),
      paymentId: z.string().min(1),
      amount: z.number().int(),
      currency: z.string().min(3).max(3),
    })
    .optional(),
});

/** Maps the gateway's event body (also spoken by the fake) to a PaymentEvent. */
export function parseGatewayEvent(body: unknown): PaymentEvent {
  const parsed = GatewayEventSchema.safeParse(body);
  if (!parsed.success) throw new WebhookSignatureError('Webhook body has an unexpected shape');
  const event = parsed.data;
  if (event.refund && (event.type === 'refund.processed' || event.type === 'refund.failed')) {
    return {
      eventId: event.id,
      kind: event.type === 'refund.processed' ? 'refunded' : 'refund_failed',
      providerRefundId: event.refund.id,
      providerPaymentId: event.refund.paymentId,
      amount: event.refund.amount,
      currency: event.refund.currency,
      raw: body,
    };
  }
  const kind =
    event.type === 'payment.captured'
      ? 'captured'
      : event.type === 'payment.failed'
        ? 'failed'
        : null;
  if (!kind || !event.payment) return { eventId: event.id, kind: 'ignored', raw: body };
  return {
    eventId: event.id,
    kind,
    providerOrderId: event.payment.orderId,
    providerPaymentId: event.payment.id,
    amount: event.payment.amount,
    currency: event.payment.currency,
    method: event.payment.method ?? null,
    raw: body,
  };
}

/**
 * The UAE gateway adapter (cards, Apple Pay). The contract is not signed yet, so this speaks a
 * plain hosted-checkout API: create a payment, get a checkout URL, receive signed webhooks.
 * Swap the paths and field names here when the gateway is chosen; nothing else changes.
 */
export class UaePaymentProvider implements PaymentProvider {
  readonly name = 'uae_gateway' as const;

  constructor(
    private readonly config: UaeGatewayConfig,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async createPayment(input: CreatePaymentInput): Promise<CreatedPayment> {
    const res = await this.fetchFn(`${this.config.url.replace(/\/$/, '')}/payments`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: input.amount,
        currency: input.currency,
        reference: input.orderNumber,
      }),
    });
    if (!res.ok) throw new Error(`UAE gateway answered ${res.status}`);
    const data = (await res.json()) as { id?: string; checkoutUrl?: string };
    if (!data.id || !data.checkoutUrl) throw new Error('UAE gateway answered without an id');
    return { providerOrderId: data.id, client: { checkoutUrl: data.checkoutUrl } };
  }

  /** POST {url}/refunds answering { id, status: 'processed' | 'pending' }. */
  async refund(input: RefundInput): Promise<RefundResult> {
    const res = await this.fetchFn(`${this.config.url.replace(/\/$/, '')}/refunds`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        paymentId: input.providerPaymentId,
        amount: input.amount,
        currency: input.currency,
        reference: input.reference,
      }),
    });
    if (!res.ok) throw new Error(`UAE gateway refund answered ${res.status}`);
    const data = (await res.json()) as { id?: string; status?: string };
    if (!data.id) throw new Error('UAE gateway answered without a refund id');
    return {
      providerRefundId: data.id,
      status: data.status === 'processed' ? 'refunded' : 'processing',
    };
  }

  parseWebhook(request: WebhookRequest): PaymentEvent {
    const expected = createHmac('sha256', this.config.webhookSecret)
      .update(request.rawBody)
      .digest('hex');
    if (!digestsMatch(expected, headerValue(request.headers, 'x-signature'))) {
      throw new WebhookSignatureError();
    }
    return parseGatewayEvent(parseJsonBody(request.rawBody));
  }
}
