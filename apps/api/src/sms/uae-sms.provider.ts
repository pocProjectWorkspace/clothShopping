import type { SmsMessage, SmsProvider } from './sms.provider';

export interface UaeSmsConfig {
  /** Gateway endpoint; the partner is still an open point in docs/01-requirements.md 1.5. */
  url: string;
  apiKey: string;
  senderId: string;
}

/**
 * UAE adapter against a JSON SMS gateway with bearer authentication. The request shape is the
 * common denominator of the regional gateways; swap the body builder once the partner is chosen.
 */
export class UaeSmsProvider implements SmsProvider {
  readonly name = 'uae-gateway';

  constructor(
    private readonly config: UaeSmsConfig,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async send(message: SmsMessage): Promise<void> {
    const res = await this.fetchFn(this.config.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${this.config.apiKey}`,
      },
      body: JSON.stringify({ to: message.to, from: this.config.senderId, body: message.body }),
    });
    if (!res.ok) throw new Error(`UAE SMS gateway answered ${res.status}`);
  }
}
