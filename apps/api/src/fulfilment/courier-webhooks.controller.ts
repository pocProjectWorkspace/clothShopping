import { BadRequestException, Controller, HttpCode, Param, Post, Req } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';

import { FulfilmentService } from './fulfilment.service';

/** Courier tracking callbacks. No session: the signature or token over the raw body authenticates. */
@Controller('webhooks/courier')
export class CourierWebhooksController {
  constructor(private readonly fulfilment: FulfilmentService) {}

  @Post(':provider')
  @HttpCode(200)
  receive(@Param('provider') provider: string, @Req() req: RawBodyRequest<Request>) {
    if (!req.rawBody) throw new BadRequestException('Webhook body is required');
    return this.fulfilment.track(provider, {
      rawBody: req.rawBody,
      headers: req.headers as Record<string, string | string[] | undefined>,
    });
  }
}
