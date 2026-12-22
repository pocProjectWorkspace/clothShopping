import { BadRequestException, Body, Controller, Param, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';

import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import type { AuthenticatedUser } from '../auth/auth.guard';
import { readRawBody } from '../common/read-body';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Market } from '../market/market.decorator';
import type { MarketRecord } from '../market/market.types';
import { RequestReturnBodySchema } from './dto/request-return.body';
import type { RequestReturnBody } from './dto/request-return.body';
import { MAX_RETURN_PHOTO_BYTES } from './return-rules';
import { ReturnsService } from './returns.service';

/** The shopper asks to return or exchange items of a delivered order (ORD-2). */
@Controller('orders/:id/returns')
@UseGuards(AuthGuard)
export class ReturnsController {
  constructor(private readonly returns: ReturnsService) {}

  /** The photo bytes are the body (image/jpeg, image/png or image/webp, up to 5 MB). */
  @Post('photos')
  async photo(
    @CurrentUser() user: AuthenticatedUser,
    @Market() market: MarketRecord,
    @Req() req: Request,
  ) {
    const type = (req.headers['content-type'] ?? '').split(';')[0]!.trim();
    if (!type.startsWith('image/')) throw new BadRequestException('Send the image as the body');
    const body = await readRawBody(req, MAX_RETURN_PHOTO_BYTES);
    return this.returns.storePhoto(user.id, market, type, body);
  }

  @Post()
  request(
    @CurrentUser() user: AuthenticatedUser,
    @Market() market: MarketRecord,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(RequestReturnBodySchema)) body: RequestReturnBody,
  ) {
    return this.returns.request(user.id, market, id, body);
  }
}
