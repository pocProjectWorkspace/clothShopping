import { Body, Controller, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { z } from 'zod';

import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import type { AuthenticatedUser } from '../auth/auth.guard';
import { CheckoutService } from '../checkout/checkout.service';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Market } from '../market/market.decorator';
import type { MarketRecord } from '../market/market.types';
import { CancellationService } from './cancellation.service';

const CancelBodySchema = z.object({ reason: z.string().trim().max(200).optional() });
type CancelBody = z.infer<typeof CancelBodySchema>;

/** The shopper cancels an order of theirs before dispatch (ORD-2). */
@Controller('orders')
@UseGuards(AuthGuard)
export class CancelController {
  constructor(
    private readonly cancellation: CancellationService,
    private readonly checkout: CheckoutService,
  ) {}

  @Post(':id/cancel')
  @HttpCode(200)
  async cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Market() market: MarketRecord,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(CancelBodySchema)) body: CancelBody,
  ) {
    await this.cancellation.cancelForUser(user.id, id, { actorId: user.id, reason: body.reason });
    return this.checkout.get(user.id, market, id);
  }
}
