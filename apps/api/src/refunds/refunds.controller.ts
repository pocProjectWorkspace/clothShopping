import { Body, Controller, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { z } from 'zod';

import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import type { AuthenticatedUser } from '../auth/auth.guard';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { toRefundView } from './refund-view';
import { RefundsService } from './refunds.service';

export const PayoutBodySchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('bank'),
    accountName: z.string().trim().min(2).max(100),
    accountNumber: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9]{6,34}$/, 'Account or IBAN number'),
    bankCode: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9]{4,20}$/)
      .nullable()
      .default(null),
  }),
  z.object({
    kind: z.literal('wallet'),
    provider: z.string().trim().min(2).max(30),
    handle: z.string().trim().min(3).max(100),
  }),
]);
type PayoutBody = z.infer<typeof PayoutBodySchema>;

/** The shopper tells us where a cash-order refund should be paid. */
@Controller('orders/:id/refunds')
@UseGuards(AuthGuard)
export class RefundsController {
  constructor(private readonly refunds: RefundsService) {}

  @Post(':refundId/payout')
  @HttpCode(200)
  async payout(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('refundId') refundId: string,
    @Body(new ZodValidationPipe(PayoutBodySchema)) body: PayoutBody,
  ) {
    return toRefundView(await this.refunds.submitPayout(user.id, id, refundId, body));
  }
}
