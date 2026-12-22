import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Ip,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';

import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import type { AuthenticatedUser } from '../auth/auth.guard';
import { Roles } from '../auth/roles';
import { RolesGuard } from '../auth/roles.guard';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { REFUND_STATUSES } from '../db/schema';
import { Market } from '../market/market.decorator';
import type { MarketRecord } from '../market/market.types';
import { RefundsService } from './refunds.service';

const StatusQuery = z.enum(REFUND_STATUSES).optional();
const CompleteBodySchema = z.object({ reference: z.string().trim().min(2).max(100) });
const DaySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Finance pays cash-order refunds and reconciles; support may look. */
@Controller('admin')
@UseGuards(AuthGuard, RolesGuard)
export class AdminRefundsController {
  constructor(private readonly refunds: RefundsService) {}

  /** Support sees the queue with masked account details; finance and admin see them in full. */
  @Get('refunds')
  @Roles('finance', 'support', 'admin')
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Market() market: MarketRecord,
    @Query('status', new ZodValidationPipe(StatusQuery)) status: z.infer<typeof StatusQuery>,
  ) {
    const showPayout = user.roles.includes('finance') || user.roles.includes('admin');
    return { items: await this.refunds.list(market, status, showPayout) };
  }

  @Post('refunds/:id/complete')
  @HttpCode(200)
  @Roles('finance', 'admin')
  complete(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Market() market: MarketRecord,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(CompleteBodySchema)) body: z.infer<typeof CompleteBodySchema>,
  ) {
    return this.refunds.complete(market, id, body.reference, { id: user.id, ip });
  }

  /** `?from=YYYY-MM-DD&to=YYYY-MM-DD`, inclusive UTC days; defaults to the last 30 days. */
  @Get('reports/refunds')
  @Roles('finance', 'admin')
  report(
    @Market() market: MarketRecord,
    @Query('from') fromRaw?: string,
    @Query('to') toRaw?: string,
  ) {
    const to = toRaw ? parseDay(toRaw) : new Date();
    const from = fromRaw ? parseDay(fromRaw) : new Date(to.getTime() - 30 * 86_400_000);
    if (from > to) throw new BadRequestException('from must not be after to');
    return this.refunds.report(market, from, to);
  }
}

function parseDay(value: string): Date {
  if (!DaySchema.safeParse(value).success) throw new BadRequestException('Dates are YYYY-MM-DD');
  const d = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) throw new BadRequestException('Dates are YYYY-MM-DD');
  return d;
}
