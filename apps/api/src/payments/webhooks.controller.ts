import { BadRequestException, Controller, HttpCode, Param, Post, Req } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';

import { PaymentsService } from './payments.service';

/** Gateway callbacks. No session: the signature over the raw body is the authentication. */
@Controller('webhooks')
export class WebhooksController {
  constructor(private readonly payments: PaymentsService) {}

  @Post(':provider')
  @HttpCode(200)
  receive(@Param('provider') provider: string, @Req() req: RawBodyRequest<Request>) {
    if (!req.rawBody) throw new BadRequestException('Webhook body is required');
    return this.payments.handleWebhook(provider, {
      rawBody: req.rawBody,
      headers: req.headers as Record<string, string | string[] | undefined>,
    });
  }
}
