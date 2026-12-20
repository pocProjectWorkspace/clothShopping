import { BadRequestException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { t } from '@kapda/catalog';

import { RateLimitService } from '../common/rate-limit.service';
import { APP_CONFIG } from '../config/config';
import type { AppConfig } from '../config/config';
import type { MarketRecord } from '../market/market.types';
import { SMS_PROVIDERS } from '../sms/sms.provider';
import type { SmsProviders } from '../sms/sms.provider';
import { UsersRepository } from '../users/users.repository';
import type { User } from '../users/users.repository';
import { OTP_MAX_ATTEMPTS, OTP_TTL_SECONDS, OtpService } from './otp.service';
import { normalisePhone } from './phone';

const HOUR = 3600;

export interface SignedIn {
  user: User;
  isNew: boolean;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly otp: OtpService,
    private readonly users: UsersRepository,
    private readonly rateLimit: RateLimitService,
    @Inject(SMS_PROVIDERS) private readonly sms: SmsProviders,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Sends a code. Limited per phone and per client IP; the SMS adapter is the market's. */
  async requestOtp(
    market: MarketRecord,
    rawPhone: string,
    ip: string,
  ): Promise<{ phone: string; expiresInSeconds: number }> {
    const phone = this.toE164(market, rawPhone);
    const limit = this.config.otp.requestsPerHour;
    await this.rateLimit.enforce(`otp:ip:${ip}`, limit, HOUR);
    await this.rateLimit.enforce(`otp:phone:${phone}`, limit, HOUR);
    const code = await this.otp.issue(market.code, phone);
    await this.sms.for(market.code).send({
      to: phone,
      market: market.code,
      body: t('sms.otp', { code, brand: t('brand.name'), minutes: OTP_TTL_SECONDS / 60 }),
    });
    return { phone, expiresInSeconds: OTP_TTL_SECONDS };
  }

  /** Checks the code, then finds the user or signs a new shopper up. */
  async verifyOtp(
    market: MarketRecord,
    rawPhone: string,
    code: string,
    ip: string,
  ): Promise<SignedIn> {
    const phone = this.toE164(market, rawPhone);
    // Guessing is bounded per challenge (five attempts) and, on top, per IP and per number.
    const limit = this.config.otp.requestsPerHour * OTP_MAX_ATTEMPTS;
    await this.rateLimit.enforce(`otp-verify:ip:${ip}`, limit, HOUR);
    await this.rateLimit.enforce(`otp-verify:phone:${phone}`, limit, HOUR);
    const result = await this.otp.verify(market.code, phone, code);
    if (!result.ok) {
      throw new UnauthorizedException({
        statusCode: 401,
        error: 'Unauthorized',
        message: 'Sign-in failed',
        ...result,
        ok: undefined,
      });
    }
    const existing = await this.users.findByPhone(phone);
    if (existing) return { user: existing, isNew: false };
    return { user: await this.users.create({ phone }), isNew: true };
  }

  private toE164(market: MarketRecord, rawPhone: string): string {
    const phone = normalisePhone(rawPhone, market.dialCode);
    if (!phone) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        message: 'Validation failed',
        issues: [{ path: ['phone'], message: 'Enter a valid mobile number' }],
      });
    }
    return phone;
  }
}
