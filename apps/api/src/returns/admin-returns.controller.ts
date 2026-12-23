import {
  Body,
  Controller,
  Get,
  HttpCode,
  Ip,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';

import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import type { AuthenticatedUser } from '../auth/auth.guard';
import { Roles } from '../auth/roles';
import { RolesGuard } from '../auth/roles.guard';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { RETURN_CONDITIONS, RETURN_STATUSES } from '../db/schema';
import { Market } from '../market/market.decorator';
import type { MarketRecord } from '../market/market.types';
import { AdminReturnsService } from './admin-returns.service';

const StatusQuery = z.enum(RETURN_STATUSES).optional();
const RejectBodySchema = z.object({ note: z.string().trim().min(1).max(500) });
const ReceiveBodySchema = z.object({
  items: z
    .array(
      z.object({
        orderItemId: z.string().uuid(),
        condition: z.enum(RETURN_CONDITIONS),
        note: z.string().trim().max(200).optional(),
      }),
    )
    .min(1)
    .max(20),
});
const PhotoIndex = z.coerce.number().int().min(1).max(5);

/** Support decides on returns; the warehouse receives them. Every write is audited. */
@Controller('admin/returns')
@UseGuards(AuthGuard, RolesGuard)
export class AdminReturnsController {
  constructor(private readonly returns: AdminReturnsService) {}

  @Get()
  @Roles('support', 'warehouse', 'admin')
  async list(
    @Market() market: MarketRecord,
    @Query('status', new ZodValidationPipe(StatusQuery)) status: z.infer<typeof StatusQuery>,
  ) {
    return { items: await this.returns.list(market, status) };
  }

  @Get(':id')
  @Roles('support', 'warehouse', 'admin')
  get(@Market() market: MarketRecord, @Param('id') id: string) {
    return this.returns.get(market, id);
  }

  @Get(':id/photos/:n')
  @Roles('support', 'warehouse', 'admin')
  async photo(
    @Market() market: MarketRecord,
    @Param('id') id: string,
    @Param('n', new ZodValidationPipe(PhotoIndex)) n: number,
    @Res() res: Response,
  ): Promise<void> {
    const stored = await this.returns.photo(market, id, n);
    res
      .status(200)
      .setHeader('Content-Type', stored.contentType)
      // Shopper-supplied bytes: never sniffed, never scripted, shown as a plain image.
      .setHeader('X-Content-Type-Options', 'nosniff')
      .setHeader('Content-Security-Policy', "default-src 'none'; sandbox")
      .setHeader('Content-Disposition', 'inline')
      .setHeader('Cache-Control', 'private, no-store')
      .send(stored.body);
  }

  @Post(':id/approve')
  @HttpCode(200)
  @Roles('support', 'admin')
  approve(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Market() market: MarketRecord,
    @Param('id') id: string,
  ) {
    return this.returns.approve(market, id, { id: user.id, ip });
  }

  @Post(':id/reject')
  @HttpCode(200)
  @Roles('support', 'admin')
  reject(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Market() market: MarketRecord,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(RejectBodySchema)) body: z.infer<typeof RejectBodySchema>,
  ) {
    return this.returns.reject(market, id, body.note, { id: user.id, ip });
  }

  @Post(':id/receive')
  @HttpCode(200)
  @Roles('warehouse', 'admin')
  receive(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Market() market: MarketRecord,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(ReceiveBodySchema)) body: z.infer<typeof ReceiveBodySchema>,
  ) {
    return this.returns.receive(market, id, body.items, { id: user.id, ip });
  }
}
