import {
  Body,
  Controller,
  HttpCode,
  Ip,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { PublicUserView } from '@kapda/catalog';
import type { Request, Response } from 'express';

import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { APP_CONFIG } from '../config/config';
import type { AppConfig } from '../config/config';
import { Inject } from '@nestjs/common';
import { Market } from '../market/market.decorator';
import type { MarketRecord } from '../market/market.types';
import type { User } from '../users/users.repository';
import { AuthService } from './auth.service';
import { clearRefreshCookie, readCookie, setRefreshCookie } from './cookies';
import { RefreshBodySchema, RequestOtpBodySchema, VerifyOtpBodySchema } from './dto/auth.bodies';
import type { RefreshBody, RequestOtpBody, VerifyOtpBody } from './dto/auth.bodies';
import { REFRESH_COOKIE } from './refresh-token';
import { SessionService } from './session.service';
import type { TokenPair } from './session.service';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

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
    @Ip() ip: string,
    @Body(new ZodValidationPipe(VerifyOtpBodySchema)) body: VerifyOtpBody,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { user, isNew } = await this.auth.verifyOtp(market, body.phone, body.code, ip);
    const pair = await this.sessions.start(user, market.code, body.client, body.device);
    return { isNew, ...this.deliver(pair, body.client, res) };
  }

  /** Web presents the cookie; mobile presents the token in the body. Either way it is rotated. */
  @Post('refresh')
  @HttpCode(200)
  async refresh(
    @Market() market: MarketRecord,
    @Req() req: Request,
    @Body(new ZodValidationPipe(RefreshBodySchema)) body: RefreshBody,
    @Res({ passthrough: true }) res: Response,
  ) {
    const fromCookie = readCookie(req.headers.cookie, REFRESH_COOKIE);
    const presented = body.refreshToken ?? fromCookie;
    if (!presented) throw new UnauthorizedException('Session expired');
    const client = body.refreshToken ? 'mobile' : 'web';
    try {
      const pair = await this.sessions.refresh(presented, market.code);
      return this.deliver(pair, client, res);
    } catch (err) {
      if (client === 'web') clearRefreshCookie(res, this.secure);
      throw err;
    }
  }

  @Post('logout')
  @HttpCode(204)
  async logout(
    @Req() req: Request,
    @Body(new ZodValidationPipe(RefreshBodySchema)) body: RefreshBody,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const presented = body.refreshToken ?? readCookie(req.headers.cookie, REFRESH_COOKIE);
    if (presented) await this.sessions.logout(presented);
    clearRefreshCookie(res, this.secure);
  }

  /** Delivers tokens the way the session was opened (cookie for web, body for mobile). */
  deliverFor(pair: TokenPair, res: Response) {
    return this.deliver(pair, pair.client, res);
  }

  private deliver(pair: TokenPair, client: 'web' | 'mobile', res: Response) {
    const base = {
      tokenType: 'Bearer' as const,
      accessToken: pair.accessToken,
      expiresInSeconds: pair.expiresInSeconds,
      user: publicUser(pair.user),
    };
    if (client === 'mobile') return { ...base, refreshToken: pair.refreshToken };
    setRefreshCookie(res, pair.refreshToken, this.secure);
    return base;
  }

  private get secure(): boolean {
    return this.config.nodeEnv === 'production';
  }
}

export function publicUser(user: User): PublicUserView {
  return {
    id: user.id,
    phone: user.phone ?? null,
    name: user.name,
    email: user.email,
    roles: user.roles,
  };
}
