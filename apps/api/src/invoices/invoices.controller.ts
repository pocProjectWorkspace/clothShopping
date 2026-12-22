import { Controller, Get, Param, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';

import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import type { AuthenticatedUser } from '../auth/auth.guard';
import { InvoicesService } from './invoices.service';

@Controller('orders')
@UseGuards(AuthGuard)
export class InvoicesController {
  constructor(private readonly invoices: InvoicesService) {}

  @Get(':id/invoice')
  view(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.invoices.viewForUser(id, user.id);
  }

  @Get(':id/credit-notes')
  async creditNotes(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return { items: await this.invoices.creditNotesForUser(id, user.id) };
  }

  @Get(':id/credit-notes/:noteId.pdf')
  async creditNotePdf(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('noteId') noteId: string,
    @Res() res: Response,
  ): Promise<void> {
    const { row, body } = await this.invoices.creditNotePdfForUser(id, noteId, user.id);
    res
      .status(200)
      .setHeader('Content-Type', 'application/pdf')
      .setHeader('Content-Disposition', `inline; filename="${row.number.replaceAll('/', '-')}.pdf"`)
      .setHeader('Cache-Control', 'private, no-store')
      .send(body);
  }

  /** Streams the PDF to the shopper who owns the order. */
  @Get(':id/invoice.pdf')
  async pdf(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Res() res: Response,
  ): Promise<void> {
    const { row, body } = await this.invoices.pdfForUser(id, user.id);
    res
      .status(200)
      .setHeader('Content-Type', 'application/pdf')
      .setHeader('Content-Disposition', `inline; filename="${row.number.replaceAll('/', '-')}.pdf"`)
      .setHeader('Cache-Control', 'private, no-store')
      .send(body);
  }
}
