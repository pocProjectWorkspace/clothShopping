import { createHmac, randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';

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
import { parseGatewayEvent } from './uae-payment.provider';

/** Known to tests and the dev helper only; production refuses PAYMENT_MODE=fake. */
export const FAKE_WEBHOOK_SECRET = 'fake-payment-webhook-secret';

/** Signs a webhook body the way the fake gateway would, for tests and the dev helper. */
export function signFakeWebhook(rawBody: string): string {
  return createHmac('sha256', FAKE_WEBHOOK_SECRET).update(rawBody).digest('hex');
}

/**
 * Stand-in gateway for tests and local development. It speaks the same event shape as the UAE
 * gateway adapter, so one webhook body format drives both. Nothing is captured until a signed
 * webhook arrives, exactly like a real gateway.
 */
@Injectable()
export class FakePaymentProvider implements PaymentProvider {
  readonly name = 'fake' as const;
  readonly created: (CreatePaymentInput & { providerOrderId: string })[] = [];
  readonly refunds: (RefundInput & { providerRefundId: string })[] = [];

  async createPayment(input: CreatePaymentInput): Promise<CreatedPayment> {
    const providerOrderId = `fake_${randomUUID()}`;
    this.created.push({ ...input, providerOrderId });
    return { providerOrderId, client: { checkoutUrl: `/dev/pay/${providerOrderId}` } };
  }

  /** Accepts every refund and leaves it processing until a signed `refund.processed` arrives. */
  async refund(input: RefundInput): Promise<RefundResult> {
    const providerRefundId = `rfnd_${randomUUID()}`;
    this.refunds.push({ ...input, providerRefundId });
    return { providerRefundId, status: 'processing' };
  }

  parseWebhook(request: WebhookRequest): PaymentEvent {
    const expected = signFakeWebhook(request.rawBody.toString('utf8'));
    if (!digestsMatch(expected, headerValue(request.headers, 'x-fake-signature'))) {
      throw new WebhookSignatureError();
    }
    return parseGatewayEvent(parseJsonBody(request.rawBody));
  }
}
