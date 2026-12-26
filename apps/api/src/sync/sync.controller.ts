import { BadRequestException, Controller, HttpCode, Post, Req } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';

import { CatalogueSyncService } from './catalogue-sync.service';

/** Where the source stack posts catalogue envelopes (T6.4a). Only a target stack answers. */
@Controller('sync')
export class SyncController {
  constructor(private readonly sync: CatalogueSyncService) {}

  @Post('catalogue')
  @HttpCode(200)
  receive(@Req() req: RawBodyRequest<Request>) {
    if (!req.rawBody) throw new BadRequestException('Body is required');
    return this.sync.receive({
      rawBody: req.rawBody,
      headers: req.headers as Record<string, string | string[] | undefined>,
    });
  }
}
