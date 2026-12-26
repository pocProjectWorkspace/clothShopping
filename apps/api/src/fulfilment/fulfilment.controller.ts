import { Body, Controller, Get, Ip, Param, Post, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';

import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import type { AuthenticatedUser } from '../auth/auth.guard';
import { Roles } from '../auth/roles';
import { RolesGuard } from '../auth/roles.guard';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { InvoicesService } from '../invoices/invoices.service';
import { Market } from '../market/market.decorator';
import type { MarketRecord } from '../market/market.types';
import { FulfilmentService } from './fulfilment.service';
import { HandoverService } from './handover.service';

/** Express 5 leaves `req.body` undefined on a bodiless POST, so the whole body is optional. */
const PackBodySchema = z
  .object({ scanned: z.array(z.string().trim().min(1).max(60)).max(500).optional() })
  .optional();
const HandoverBodySchema = z.object({ shipmentIds: z.array(z.string().uuid()).min(1).max(500) });

/** Warehouse staff: the queue, pick lists, packing (which books the courier), labels and invoices. */
@Controller('admin')
@UseGuards(AuthGuard, RolesGuard)
@Roles('warehouse', 'admin')
export class FulfilmentController {
  constructor(
    private readonly fulfilment: FulfilmentService,
    private readonly invoices: InvoicesService,
    private readonly handovers: HandoverService,
  ) {}

  @Get('warehouse/queue')
  async queue(@Market() market: MarketRecord) {
    return { items: await this.fulfilment.queue(market) };
  }

  /** Packed parcels waiting for their courier (T5.7b). */
  @Get('warehouse/handover')
  async pendingHandover(@Market() market: MarketRecord) {
    return { items: await this.handovers.pending(market) };
  }

  @Post('warehouse/handover')
  handOver(
    @Market() market: MarketRecord,
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Body(new ZodValidationPipe(HandoverBodySchema)) body: z.infer<typeof HandoverBodySchema>,
  ) {
    return this.handovers.handOver(market, body.shipmentIds, { id: user.id, ip });
  }

  @Get('warehouse/handovers/:id')
  handover(@Market() market: MarketRecord, @Param('id') id: string) {
    return this.handovers.view(market, id);
  }

  @Get('orders/:id/pick-list')
  pickList(@Market() market: MarketRecord, @Param('id') id: string) {
    return this.fulfilment.pickList(market, id);
  }

  @Post('orders/:id/pack')
  pack(
    @Market() market: MarketRecord,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Ip() ip: string,
    @Body(new ZodValidationPipe(PackBodySchema)) body: z.infer<typeof PackBodySchema>,
  ) {
    return this.fulfilment.pack(market, id, { id: user.id, ip }, body?.scanned);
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

  /** The invoice that goes in the parcel. Issued now if the background attempt failed. */
  @Get('orders/:id/invoice.pdf')
  async invoice(
    @Market() market: MarketRecord,
    @Param('id') id: string,
    @Res() res: Response,
  ): Promise<void> {
    const { row, body } = await this.invoices.pdfForMarket(market.code, id);
    res
      .status(200)
      .setHeader('Content-Type', 'application/pdf')
      .setHeader('Content-Disposition', `inline; filename="${row.number.replaceAll('/', '-')}.pdf"`)
      .setHeader('Cache-Control', 'private, no-store')
      .send(body);
  }
}
