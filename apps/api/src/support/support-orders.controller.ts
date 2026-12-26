import { Body, Controller, Get, HttpCode, Ip, Param, Post, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';

import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import type { AuthenticatedUser } from '../auth/auth.guard';
import { Roles } from '../auth/roles';
import { RolesGuard } from '../auth/roles.guard';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { ORDER_STATUSES } from '../db/schema';
import { Market } from '../market/market.decorator';
import type { MarketRecord } from '../market/market.types';
import { RequestReturnBodySchema } from '../returns/dto/request-return.body';
import { ReturnsService } from '../returns/returns.service';
import { SupportOrdersService } from './support-orders.service';

const SearchQuerySchema = z.object({
  q: z.string().trim().min(1).max(60).optional(),
  status: z.enum(ORDER_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
const RefundBodySchema = z.object({
  amount: z.number().int().min(1),
  reason: z.string().trim().min(1).max(200),
});
/** Support cannot attach photos; the shopper's own request does that. */
const StaffReturnBodySchema = RequestReturnBodySchema.omit({ photos: true }).transform((b) => ({
  ...b,
  photos: [] as string[],
}));

/** Support looks orders up and acts for shoppers (ADM-2); cancelling sits beside this in the cancellation module. */
@Controller('admin/orders')
@UseGuards(AuthGuard, RolesGuard)
@Roles('support', 'admin')
export class SupportOrdersController {
  constructor(
    private readonly support: SupportOrdersService,
    private readonly returns: ReturnsService,
  ) {}

  @Get()
  search(
    @Market() market: MarketRecord,
    @Query(new ZodValidationPipe(SearchQuerySchema)) query: z.infer<typeof SearchQuerySchema>,
  ) {
    return this.support.search(market, query);
  }

  @Get(':id')
  get(@Market() market: MarketRecord, @Param('id') id: string) {
    return this.support.get(market, id);
  }

  @Post(':id/refunds')
  @HttpCode(201)
  refund(
    @Market() market: MarketRecord,
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(RefundBodySchema)) body: z.infer<typeof RefundBodySchema>,
  ) {
    return this.support.refund(market, id, body, { id: user.id, ip });
  }

  @Post(':id/returns')
  @HttpCode(201)
  raiseReturn(
    @Market() market: MarketRecord,
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(StaffReturnBodySchema)) body: z.infer<typeof StaffReturnBodySchema>,
  ) {
    return this.returns.requestForStaff(market, id, body, { id: user.id, ip });
  }
}
