import type { EmailMessage, EmailProvider, WhatsAppMessage, WhatsAppProvider } from './channels';

export interface Msg91WhatsAppConfig {
  authKey: string;
  /** The business number registered with MSG91, digits only. */
  number: string;
  /** An approved template with one body variable. */
  template: string;
}

/** MSG91 WhatsApp outbound API, the India adapter. https://docs.msg91.com/whatsapp */
export class Msg91WhatsAppProvider implements WhatsAppProvider {
  readonly name = 'msg91-whatsapp';

  constructor(
    private readonly config: Msg91WhatsAppConfig,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async send(message: WhatsAppMessage): Promise<void> {
    const res = await this.fetchFn(
      'https://control.msg91.com/api/v5/whatsapp/whatsapp-outbound-message/bulk/',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', authkey: this.config.authKey },
        body: JSON.stringify({
          integrated_number: this.config.number,
          content_type: 'template',
          payload: {
            messaging_product: 'whatsapp',
            type: 'template',
            template: {
              name: this.config.template,
              language: { code: 'en', policy: 'deterministic' },
              to_and_components: [
                {
                  to: [message.to.replace('+', '')],
                  components: { body_1: { type: 'text', value: message.body } },
                },
              ],
            },
          },
        }),
      },
    );
    if (!res.ok) throw new Error(`MSG91 WhatsApp answered ${res.status}`);
  }
}

export interface UaeWhatsAppConfig {
  url: string;
  apiKey: string;
}

/** UAE adapter against a JSON WhatsApp gateway with bearer authentication; partner still open. */
export class UaeWhatsAppProvider implements WhatsAppProvider {
  readonly name = 'uae-whatsapp';

  constructor(
    private readonly config: UaeWhatsAppConfig,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async send(message: WhatsAppMessage): Promise<void> {
    const res = await this.fetchFn(this.config.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${this.config.apiKey}`,
      },
      body: JSON.stringify({ to: message.to, body: message.body }),
    });
    if (!res.ok) throw new Error(`UAE WhatsApp gateway answered ${res.status}`);
  }
}

export interface HttpEmailConfig {
  url: string;
  apiKey: string;
  /** `Name <address>` */
  from: string;
}

/**
 * Transactional email through a JSON API with bearer authentication (the shape Resend,
 * Postmark and SES-fronting gateways all accept with a thin mapping). Each market's deployment
 * points at an endpoint in its own region, so mail never crosses the data boundary.
 */
export class HttpEmailProvider implements EmailProvider {
  readonly name = 'http-email';

  constructor(
    private readonly config: HttpEmailConfig,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async send(message: EmailMessage): Promise<void> {
    const res = await this.fetchFn(this.config.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${this.config.apiKey}`,
      },
      body: JSON.stringify({
        from: this.config.from,
        to: [message.to],
        subject: message.subject,
        text: message.text,
      }),
    });
    if (!res.ok) throw new Error(`Email API answered ${res.status}`);
  }
}
