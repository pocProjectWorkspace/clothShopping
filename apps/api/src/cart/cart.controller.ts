import { Body, Controller, Get, HttpCode, Param, Post, Put, UseGuards } from '@nestjs/common';

import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import type { AuthenticatedUser } from '../auth/auth.guard';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Market } from '../market/market.decorator';
import type { MarketRecord } from '../market/market.types';
import { CartService } from './cart.service';
import {
  CartVariantParamSchema,
  MergeCartBodySchema,
  SetCartCouponBodySchema,
  SetCartItemBodySchema,
} from './dto/cart.bodies';
import type { MergeCartBody, SetCartCouponBody, SetCartItemBody } from './dto/cart.bodies';
import { PriceCartBodySchema } from './dto/price-cart.body';
import type { PriceCartBody } from './dto/price-cart.body';

@Controller('cart')
export class CartController {
  constructor(private readonly cart: CartService) {}

  /** Guests: price the device bag. */
  @Post('price')
  @HttpCode(200)
  price(
    @Market() market: MarketRecord,
    @Body(new ZodValidationPipe(PriceCartBodySchema)) body: PriceCartBody,
  ) {
    return this.cart.price(market, body);
  }

  @Get()
  @UseGuards(AuthGuard)
  get(@CurrentUser() user: AuthenticatedUser, @Market() market: MarketRecord) {
    return this.cart.get(user.id, market);
  }

  @Put('items/:variantId')
  @UseGuards(AuthGuard)
  setItem(
    @CurrentUser() user: AuthenticatedUser,
    @Market() market: MarketRecord,
    @Param(new ZodValidationPipe(CartVariantParamSchema)) params: { variantId: string },
    @Body(new ZodValidationPipe(SetCartItemBodySchema)) body: SetCartItemBody,
  ) {
    return this.cart.setItem(user.id, market, params.variantId, body.quantity);
  }

  @Put('coupon')
  @UseGuards(AuthGuard)
  setCoupon(
    @CurrentUser() user: AuthenticatedUser,
    @Market() market: MarketRecord,
    @Body(new ZodValidationPipe(SetCartCouponBodySchema)) body: SetCartCouponBody,
  ) {
    return this.cart.setCoupon(user.id, market, body);
  }

  @Post('merge')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  merge(
    @CurrentUser() user: AuthenticatedUser,
    @Market() market: MarketRecord,
    @Body(new ZodValidationPipe(MergeCartBodySchema)) body: MergeCartBody,
  ) {
    return this.cart.merge(user.id, market, body);
  }
}
