import {
  BadRequestException,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Query,
} from '@nestjs/common';
import { z } from 'zod';

import { normalisePhone } from '../auth/phone';
import { APP_CONFIG } from '../config/config';
import type { AppConfig } from '../config/config';
import { Market } from '../market/market.decorator';
import type { MarketRecord } from '../market/market.types';
import { FakeSmsProvider } from '../sms/fake-sms.provider';

const QuerySchema = z.object({ phone: z.string().trim().min(5).max(20) });

/**
 * Development helpers. With SMS_MODE=fake no text message leaves the machine, so the code a
 * shopper would have received is read back here (Playwright signs in this way). The route
 * answers 404 whenever a real SMS provider is configured, and production refuses fake mode.
 */
@Controller('dev')
export class DevController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly fake: FakeSmsProvider,
  ) {}

  @Get('otp')
  lastOtp(@Market() market: MarketRecord, @Query() raw: unknown) {
    if (this.config.sms.mode !== 'fake') throw new NotFoundException();
    const parsed = QuerySchema.safeParse(raw);
    if (!parsed.success) throw new BadRequestException('phone is required');
    const phone = normalisePhone(parsed.data.phone, market.dialCode);
    if (!phone) throw new BadRequestException('Not a phone number');
    const message = [...this.fake.sent].reverse().find((m) => m.to === phone);
    const code = message?.body.match(/\b(\d{6})\b/)?.[1];
    if (!code) throw new NotFoundException('No code has been sent to that phone');
    return { phone, code };
  }
}
