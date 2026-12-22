import { createHash, createHmac } from 'node:crypto';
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

export interface RazorpayConfig {
  keyId: string;
  keySecret: string;
  webhookSecret: string;
}

const BASE = 'https://api.razorpay.com/v1';

const RazorpayEventSchema = z.object({
  event: z.string(),
  payload: z
    .object({
      payment: z
        .object({
          entity: z.object({
            id: z.string().min(1),
            order_id: z.string().min(1),
            amount: z.number().int(),
            currency: z.string().min(3).max(3),
            method: z.string().nullable().optional(),
          }),
        })
        .optional(),
      refund: z
        .object({
          entity: z.object({
            id: z.string().min(1),
            payment_id: z.string().min(1),
            amount: z.number().int(),
            currency: z.string().min(3).max(3),
          }),
        })
        .optional(),
    })
    .optional(),
});

/** Razorpay, the India adapter (UPI, cards, wallets, EMI). https://razorpay.com/docs/api */
export class RazorpayPaymentProvider implements PaymentProvider {
  readonly name = 'razorpay' as const;

  constructor(
    private readonly config: RazorpayConfig,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async createPayment(input: CreatePaymentInput): Promise<CreatedPayment> {
    const auth = Buffer.from(`${this.config.keyId}:${this.config.keySecret}`).toString('base64');
    const res = await this.fetchFn(`${BASE}/orders`, {
      method: 'POST',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount: input.amount,
        currency: input.currency,
        receipt: input.orderNumber,
        notes: { order_id: input.orderId },
      }),
    });
    if (!res.ok) throw new Error(`Razorpay answered ${res.status}`);
    const data = (await res.json()) as { id?: string };
    if (!data.id) throw new Error('Razorpay answered without an order id');
    return {
      providerOrderId: data.id,
      client: { keyId: this.config.keyId, razorpayOrderId: data.id },
    };
  }

  /** POST /v1/payments/:id/refund; Razorpay answers `processed` at once or `pending`. */
  async refund(input: RefundInput): Promise<RefundResult> {
    const auth = Buffer.from(`${this.config.keyId}:${this.config.keySecret}`).toString('base64');
    const res = await this.fetchFn(
      `${BASE}/payments/${encodeURIComponent(input.providerPaymentId)}/refund`,
      {
        method: 'POST',
        headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: input.amount,
          speed: 'normal',
          receipt: input.reference,
          notes: { refund_id: input.reference },
        }),
      },
    );
    if (!res.ok) throw new Error(`Razorpay refund answered ${res.status}`);
    const data = (await res.json()) as { id?: string; status?: string };
    if (!data.id) throw new Error('Razorpay answered without a refund id');
    return {
      providerRefundId: data.id,
      status: data.status === 'processed' ? 'refunded' : 'processing',
    };
  }

  parseWebhook(request: WebhookRequest): PaymentEvent {
    const expected = createHmac('sha256', this.config.webhookSecret)
      .update(request.rawBody)
      .digest('hex');
    if (!digestsMatch(expected, headerValue(request.headers, 'x-razorpay-signature'))) {
      throw new WebhookSignatureError();
    }
    const body = parseJsonBody(request.rawBody);
    const parsed = RazorpayEventSchema.safeParse(body);
    if (!parsed.success) throw new WebhookSignatureError('Webhook body has an unexpected shape');
    // Razorpay sends an event id header; fall back to a body digest so a replay is still seen.
    const eventId =
      headerValue(request.headers, 'x-razorpay-event-id') ??
      createHash('sha256').update(request.rawBody).digest('hex');
    const kind =
      parsed.data.event === 'payment.captured'
        ? 'captured'
        : parsed.data.event === 'payment.failed'
          ? 'failed'
          : null;
    const refund = parsed.data.payload?.refund?.entity;
    if (
      refund &&
      (parsed.data.event === 'refund.processed' || parsed.data.event === 'refund.failed')
    ) {
      return {
        eventId,
        kind: parsed.data.event === 'refund.processed' ? 'refunded' : 'refund_failed',
        providerRefundId: refund.id,
        providerPaymentId: refund.payment_id,
        amount: refund.amount,
        currency: refund.currency,
        raw: body,
      };
    }
    const entity = parsed.data.payload?.payment?.entity;
    if (!kind || !entity) return { eventId, kind: 'ignored', raw: body };
    return {
      eventId,
      kind,
      providerOrderId: entity.order_id,
      providerPaymentId: entity.id,
      amount: entity.amount,
      currency: entity.currency,
      method: entity.method ?? null,
      raw: body,
    };
  }
}
