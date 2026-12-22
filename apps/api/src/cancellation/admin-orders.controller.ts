import { Body, Controller, HttpCode, Ip, Param, Post, UseGuards } from '@nestjs/common';
import { z } from 'zod';

import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import type { AuthenticatedUser } from '../auth/auth.guard';
import { Roles } from '../auth/roles';
import { RolesGuard } from '../auth/roles.guard';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { CancellationService } from './cancellation.service';

const StaffCancelBodySchema = z.object({ reason: z.string().trim().min(1).max(200) });
type StaffCancelBody = z.infer<typeof StaffCancelBodySchema>;

/** Support acts on orders for shoppers (ADM-2). Every write is audited. */
@Controller('admin/orders')
@UseGuards(AuthGuard, RolesGuard)
@Roles('support', 'admin')
export class AdminOrdersController {
  constructor(private readonly cancellation: CancellationService) {}

  @Post(':id/cancel')
  @HttpCode(200)
  async cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(StaffCancelBodySchema)) body: StaffCancelBody,
  ) {
    const order = await this.cancellation.cancelAsStaff(id, {
      actorId: user.id,
      reason: body.reason,
      ip,
    });
    return { id: order.id, number: order.number, status: order.status };
  }
}
