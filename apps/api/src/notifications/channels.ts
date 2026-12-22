import { Injectable } from '@nestjs/common';
import type { MarketCode } from '@kapda/catalog';

/**
 * The channels of ORD-3 besides SMS (which lives in `src/sms`). Each sits behind an interface
 * with one adapter per market and a fake that records instead of sending.
 */

export interface WhatsAppMessage {
  /** E.164 */
  to: string;
  body: string;
  market: MarketCode;
}
export interface WhatsAppProvider {
  readonly name: string;
  send(message: WhatsAppMessage): Promise<void>;
}

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  market: MarketCode;
}
export interface EmailProvider {
  readonly name: string;
  send(message: EmailMessage): Promise<void>;
}

export interface PushMessage {
  userId: string;
  title: string;
  body: string;
  /** Opens the order when tapped (docs/03 "Updates"). */
  data: { orderId: string };
  market: MarketCode;
}
export interface PushProvider {
  readonly name: string;
  /** Resolves with how many devices were reached; 0 means the shopper has none registered. */
  send(message: PushMessage): Promise<number>;
}

export interface ChannelProviders<P> {
  for(market: MarketCode): P;
}

export const WHATSAPP_PROVIDERS = Symbol('WhatsAppProviders');
export const EMAIL_PROVIDERS = Symbol('EmailProviders');
export const PUSH_PROVIDERS = Symbol('PushProviders');

@Injectable()
export class FakeWhatsAppProvider implements WhatsAppProvider {
  readonly name = 'fake';
  readonly sent: WhatsAppMessage[] = [];
  async send(message: WhatsAppMessage): Promise<void> {
    this.sent.push(message);
  }
}

@Injectable()
export class FakeEmailProvider implements EmailProvider {
  readonly name = 'fake';
  readonly sent: EmailMessage[] = [];
  async send(message: EmailMessage): Promise<void> {
    this.sent.push(message);
  }
}

/** Records every push as reaching one device. T7.6 adds the Expo adapter and the devices table. */
@Injectable()
export class FakePushProvider implements PushProvider {
  readonly name = 'fake';
  readonly sent: PushMessage[] = [];
  async send(message: PushMessage): Promise<number> {
    this.sent.push(message);
    return 1;
  }
}

/** PUSH_MODE=off until T7.6: every push is recorded as skipped. */
export class NoPushProvider implements PushProvider {
  readonly name = 'off';
  async send(): Promise<number> {
    return 0;
  }
}
