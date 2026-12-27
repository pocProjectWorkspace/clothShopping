import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Inject,
  Param,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';

import { APP_CONFIG } from '../config/config';
import type { AppConfig } from '../config/config';
import { RateLimitService } from '../common/rate-limit.service';

import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import type { AuthenticatedUser } from '../auth/auth.guard';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Market } from '../market/market.decorator';
import type { MarketRecord } from '../market/market.types';
import { CheckoutService } from './checkout.service';
import { IdempotencyKeySchema, PlaceOrderBodySchema } from './dto/place-order.body';
import type { PlaceOrderBody } from './dto/place-order.body';

@Controller('orders')
@UseGuards(AuthGuard)
export class CheckoutController {
  constructor(
    private readonly checkout: CheckoutService,
    private readonly rateLimit: RateLimitService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Places an order from the account cart. 201 when created, 200 when the key was seen before. */
  @Post()
  async place(
    @CurrentUser() user: AuthenticatedUser,
    @Market() market: MarketRecord,
    @Headers('idempotency-key') rawKey: string | undefined,
    @Body(new ZodValidationPipe(PlaceOrderBodySchema)) body: PlaceOrderBody,
    @Res({ passthrough: true }) res: Response,
  ) {
    // Orders per shopper per minute: a script cannot flood the warehouse or burn reservations.
    await this.rateLimit.enforce(
      `checkout:${user.id}`,
      this.config.rateLimits.checkoutPerMinute,
      60,
    );
    const key = IdempotencyKeySchema.safeParse(rawKey);
    if (!key.success) throw new BadRequestException('Idempotency-Key header is required');
    const { order, created } = await this.checkout.place(user.id, market, body, key.data);
    res.status(created ? 201 : 200);
    return order;
  }

  @Get()
  async list(@CurrentUser() user: AuthenticatedUser, @Market() market: MarketRecord) {
    return { items: await this.checkout.list(user.id, market) };
  }

  @Get(':id')
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Market() market: MarketRecord,
    @Param('id') id: string,
  ) {
    return this.checkout.get(user.id, market, id);
  }
}
