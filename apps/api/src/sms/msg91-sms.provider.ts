import type { SmsMessage, SmsProvider } from './sms.provider';

export interface Msg91Config {
  authKey: string;
  /** A DLT-approved transactional template with a `body` variable. */
  templateId: string;
  senderId: string;
}

/** MSG91 Flow API, the India adapter. https://docs.msg91.com/sms */
export class Msg91SmsProvider implements SmsProvider {
  readonly name = 'msg91';

  constructor(
    private readonly config: Msg91Config,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async send(message: SmsMessage): Promise<void> {
    const res = await this.fetchFn('https://control.msg91.com/api/v5/flow', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authkey: this.config.authKey },
      body: JSON.stringify({
        template_id: this.config.templateId,
        sender: this.config.senderId,
        short_url: '0',
        recipients: [{ mobiles: message.to.replace('+', ''), body: message.body }],
      }),
    });
    if (!res.ok) throw new Error(`MSG91 answered ${res.status}`);
    const data = (await res.json()) as { type?: string; message?: string };
    if (data.type && data.type !== 'success')
      throw new Error(`MSG91 rejected the message: ${data.type}`);
  }
}
