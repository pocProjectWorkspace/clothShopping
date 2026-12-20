import type { MarketCode } from '@kapda/catalog';

export interface SmsMessage {
  /** E.164 */
  to: string;
  body: string;
  market: MarketCode;
}

/** One adapter per market (MSG91 in India, a UAE gateway) plus a fake for tests and local dev. */
export interface SmsProvider {
  readonly name: string;
  send(message: SmsMessage): Promise<void>;
}

/** Picks the adapter for a market. */
export interface SmsProviders {
  for(market: MarketCode): SmsProvider;
}

export const SMS_PROVIDERS = Symbol('SmsProviders');
