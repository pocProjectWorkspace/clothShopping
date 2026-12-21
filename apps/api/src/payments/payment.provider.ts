import { timingSafeEqual } from 'node:crypto';
import type { Currency, MarketCode } from '@kapda/catalog';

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

export interface WebhookRequest {
  rawBody: Buffer;
  headers: Record<string, string | string[] | undefined>;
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

/** The signature did not verify (or was missing). The webhook is refused and not stored. */
export class WebhookSignatureError extends Error {
  constructor(message = 'Webhook signature did not verify') {
    super(message);
    this.name = 'WebhookSignatureError';
  }
}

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

export function headerValue(headers: WebhookRequest['headers'], name: string): string | undefined {
  const value = headers[name] ?? headers[name.toLowerCase()];
  return Array.isArray(value) ? value[0] : value;
}

/** Constant-time comparison of two hex digests; false when either is missing or malformed. */
export function digestsMatch(expected: string, given: string | undefined): boolean {
  if (!given) return false;
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(given, 'hex');
  return a.length > 0 && a.length === b.length && timingSafeEqual(a, b);
}

export function parseJsonBody(raw: Buffer): unknown {
  try {
    return JSON.parse(raw.toString('utf8')) as unknown;
  } catch {
    throw new WebhookSignatureError('Webhook body is not JSON');
  }
}
