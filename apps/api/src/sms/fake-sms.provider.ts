import { Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';

import type { SmsMessage, SmsProvider } from './sms.provider';

/** Records every message instead of sending it. Used by tests and by SMS_MODE=fake in development. */
@Injectable()
export class FakeSmsProvider implements SmsProvider {
  readonly name = 'fake';
  readonly sent: SmsMessage[] = [];
  /** Tests set this to make the next N sends throw, to exercise retries. */
  failNext = 0;

  constructor(private readonly logger: PinoLogger) {
    this.logger.setContext(FakeSmsProvider.name);
  }

  async send(message: SmsMessage): Promise<void> {
    if (this.failNext > 0) {
      this.failNext -= 1;
      throw new Error('fake SMS gateway is down');
    }
    this.sent.push(message);
    // Local development only: SMS_MODE=fake is refused in production by the config module.
    this.logger.info({ market: message.market, fakeSms: message.body }, 'fake SMS (not sent)');
  }
}
