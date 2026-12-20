import {
  Body,
  Controller,
  ForbiddenException,
  HttpCode,
  Post,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';

import { RateLimitService } from '../common/rate-limit.service';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Market } from '../market/market.decorator';
import type { MarketRecord } from '../market/market.types';
import { UsersRepository } from '../users/users.repository';
import { AuthController } from './auth.controller';
import { AuthGuard, CurrentUser } from './auth.guard';
import type { AuthenticatedUser } from './auth.guard';
import { isStaff } from './roles';
import { SessionService } from './session.service';
import { TotpService } from './totp.service';

const CodeBodySchema = z.object({ code: z.string().regex(/^[0-9]{6}$/, 'Enter the 6-digit code') });
type CodeBody = z.infer<typeof CodeBodySchema>;

/** Staff 2-step verification: enrol an authenticator app, confirm it, then step the session up. */
@Controller('auth/totp')
@UseGuards(AuthGuard)
export class TotpController {
  constructor(
    private readonly totp: TotpService,
    private readonly users: UsersRepository,
    private readonly sessions: SessionService,
    private readonly rateLimit: RateLimitService,
    private readonly auth: AuthController,
  ) {}

  @Post('enrol')
  @HttpCode(200)
  async enrol(@CurrentUser() current: AuthenticatedUser) {
    const user = await this.staff(current.id);
    const result = await this.totp.enrol(user.id, user.phone ?? user.id);
    if (!result) throw new ForbiddenException('2-step verification is already set up');
    return result;
  }

  @Post('confirm')
  @HttpCode(204)
  async confirm(
    @CurrentUser() current: AuthenticatedUser,
    @Body(new ZodValidationPipe(CodeBodySchema)) body: CodeBody,
  ): Promise<void> {
    const user = await this.staff(current.id);
    await this.rateLimit.enforce(`totp:${user.id}`, 5, 300);
    if (!(await this.totp.confirm(user.id, body.code)))
      throw new UnauthorizedException('Wrong code');
  }

  @Post('verify')
  @HttpCode(200)
  async verify(
    @Market() market: MarketRecord,
    @CurrentUser() current: AuthenticatedUser,
    @Body(new ZodValidationPipe(CodeBodySchema)) body: CodeBody,
    @Res({ passthrough: true }) res: Response,
  ) {
    const user = await this.staff(current.id);
    await this.rateLimit.enforce(`totp:${user.id}`, 5, 300);
    if (!(await this.totp.verify(user.id, body.code)))
      throw new UnauthorizedException('Wrong code');
    const pair = await this.sessions.stepUp(user, market.code, current.claims.sid);
    return this.auth.deliverFor(pair, res);
  }

  private async staff(userId: string) {
    const user = await this.users.findById(userId);
    if (!user || user.status !== 'active' || !isStaff(user.roles)) {
      throw new ForbiddenException({ statusCode: 403, error: 'Forbidden', message: 'Staff only' });
    }
    return user;
  }
}
