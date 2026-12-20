import { Body, Controller, HttpCode, Ip, Post } from '@nestjs/common';

import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Market } from '../market/market.decorator';
import type { MarketRecord } from '../market/market.types';
import { AuthService } from './auth.service';
import { RequestOtpBodySchema, VerifyOtpBodySchema } from './dto/auth.bodies';
import type { RequestOtpBody, VerifyOtpBody } from './dto/auth.bodies';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('otp')
  @HttpCode(200)
  requestOtp(
    @Market() market: MarketRecord,
    @Ip() ip: string,
    @Body(new ZodValidationPipe(RequestOtpBodySchema)) body: RequestOtpBody,
  ) {
    return this.auth.requestOtp(market, body.phone, ip);
  }

  @Post('verify')
  @HttpCode(200)
  async verify(
    @Market() market: MarketRecord,
    @Body(new ZodValidationPipe(VerifyOtpBodySchema)) body: VerifyOtpBody,
  ) {
    const { user, isNew } = await this.auth.verifyOtp(market, body.phone, body.code);
    return { isNew, user: publicUser(user) };
  }
}

function publicUser(user: {
  id: string;
  phone: string;
  name: string | null;
  email: string | null;
  roles: string[];
}) {
  return { id: user.id, phone: user.phone, name: user.name, email: user.email, roles: user.roles };
}
