import { Controller, Param, Post, UseGuards } from '@nestjs/common';

import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import type { AuthenticatedUser } from '../auth/auth.guard';
import { Market } from '../market/market.decorator';
import type { MarketRecord } from '../market/market.types';
import { PaymentsService } from './payments.service';

@Controller('orders')
@UseGuards(AuthGuard)
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  /** Opens (or returns the open) gateway order for an order awaiting payment. */
  @Post(':id/pay')
  pay(
    @CurrentUser() user: AuthenticatedUser,
    @Market() market: MarketRecord,
    @Param('id') id: string,
  ) {
    return this.payments.start(user.id, market, id);
  }
}
