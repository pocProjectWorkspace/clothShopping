import type { Currency, MarketCode } from '@kapda/catalog';

import type { WebhookRequest } from '../common/webhook';

/** Shared with the courier adapters; re-exported so the payment adapters read as before. */
export { WebhookSignatureError, digestsMatch, headerValue, parseJsonBody } from '../common/webhook';
export type { WebhookRequest } from '../common/webhook';

export interface CreatePaymentInput {
  orderId: string;
  orderNumber: string;
  /** Minor units of `currency`. */
  amount: number;
  currency: Currency;
}

export interface CreatedPayment {
  /** The gateway's id for this payment attempt; webhooks refer back to it. */
  providerOrderId: string;
  /** What the client needs to open the gateway's checkout (a public key id, a checkout URL). Never a secret. */
  client: Record<string, string>;
}

/** A verified gateway event, reduced to what the order needs to know. */
export type PaymentEvent =
  | {
      eventId: string;
      kind: 'captured' | 'failed';
      providerOrderId: string;
      providerPaymentId: string;
      amount: number;
      currency: string;
      method: string | null;
      raw: unknown;
    }
  | { eventId: string; kind: 'ignored'; raw: unknown };

/** One adapter per market (Razorpay in India, the UAE gateway) plus a fake for tests and dev. */
export interface PaymentProvider {
  readonly name: 'razorpay' | 'uae_gateway' | 'fake';
  createPayment(input: CreatePaymentInput): Promise<CreatedPayment>;
  /** Verifies the signature and maps the body. Throws WebhookSignatureError when it does not verify. */
  parseWebhook(request: WebhookRequest): PaymentEvent;
}

export interface PaymentProviders {
  for(market: MarketCode): PaymentProvider;
  /** The provider a webhook URL names, or null when no such provider is configured. */
  byName(name: string): PaymentProvider | null;
}

export const PAYMENT_PROVIDERS = Symbol('PaymentProviders');
