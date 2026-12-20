import { Inject, Injectable } from '@nestjs/common';
import type { MarketCode } from '@kapda/catalog';
import type { Redis } from 'ioredis';

import { APP_CONFIG } from '../config/config';
import type { AppConfig } from '../config/config';
import { REDIS } from '../redis/redis.module';
import { generateCode, hashCode } from './otp';

export const OTP_TTL_SECONDS = 300;
export const OTP_MAX_ATTEMPTS = 5;

export function otpKey(market: MarketCode, phone: string): string {
  return `otp:${market}:${phone}`;
}

export type OtpVerification =
  | { ok: true }
  | { ok: false; reason: 'wrong_code'; attemptsLeft: number }
  | { ok: false; reason: 'too_many_attempts' }
  | { ok: false; reason: 'expired' };

/** One-time codes live only in Redis, hashed, for five minutes, with an attempt counter. */
@Injectable()
export class OtpService {
  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Creates (or replaces) the challenge for a phone and returns the code to send. */
  async issue(market: MarketCode, phone: string): Promise<string> {
    const code = generateCode();
    const key = otpKey(market, phone);
    await this.redis
      .multi()
      .del(key)
      .hset(key, { hash: hashCode(code, phone, this.config.otp.secret), attempts: 0 })
      .expire(key, OTP_TTL_SECONDS)
      .exec();
    return code;
  }

  async verify(market: MarketCode, phone: string, code: string): Promise<OtpVerification> {
    const key = otpKey(market, phone);
    const stored = await this.redis.hget(key, 'hash');
    if (!stored) return { ok: false, reason: 'expired' };
    if (stored === hashCode(code, phone, this.config.otp.secret)) {
      await this.redis.del(key);
      return { ok: true };
    }
    const attempts = await this.redis.hincrby(key, 'attempts', 1);
    if (attempts >= OTP_MAX_ATTEMPTS) {
      await this.redis.del(key);
      return { ok: false, reason: 'too_many_attempts' };
    }
    return { ok: false, reason: 'wrong_code', attemptsLeft: OTP_MAX_ATTEMPTS - attempts };
  }
}
