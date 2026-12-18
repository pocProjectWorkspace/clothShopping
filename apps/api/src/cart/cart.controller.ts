import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import type { MarketCode } from '@kapda/catalog';

import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Market } from '../market/market.decorator';
import { CartService } from './cart.service';
import { PriceCartBodySchema } from './dto/price-cart.body';
import type { PriceCartBody } from './dto/price-cart.body';

@Controller('cart')
export class CartController {
  constructor(private readonly cart: CartService) {}

  @Post('price')
  @HttpCode(200)
  price(
    @Market() market: MarketCode,
    @Body(new ZodValidationPipe(PriceCartBodySchema)) body: PriceCartBody,
  ) {
    return this.cart.price(market, body);
  }
}
