import { Controller, Get, Ip, Param, Post, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';

import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import type { AuthenticatedUser } from '../auth/auth.guard';
import { Roles } from '../auth/roles';
import { RolesGuard } from '../auth/roles.guard';
import { Market } from '../market/market.decorator';
import type { MarketRecord } from '../market/market.types';
import { FulfilmentService } from './fulfilment.service';

/** Warehouse staff: the queue of orders to pack, packing (which books the courier) and labels. */
@Controller('admin')
@UseGuards(AuthGuard, RolesGuard)
@Roles('warehouse', 'admin')
export class FulfilmentController {
  constructor(private readonly fulfilment: FulfilmentService) {}

  @Get('warehouse/queue')
  async queue(@Market() market: MarketRecord) {
    return { items: await this.fulfilment.queue(market) };
  }

  @Post('orders/:id/pack')
  pack(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Ip() ip: string) {
    return this.fulfilment.pack(id, { id: user.id, ip });
  }

  @Get('orders/:id/label.pdf')
  async label(@Param('id') id: string, @Res() res: Response): Promise<void> {
    const { shipment, body } = await this.fulfilment.label(id);
    res
      .status(200)
      .setHeader('Content-Type', 'application/pdf')
      .setHeader('Content-Disposition', `inline; filename="${shipment.awb}.pdf"`)
      .setHeader('Cache-Control', 'private, no-store')
      .send(body);
  }
}
