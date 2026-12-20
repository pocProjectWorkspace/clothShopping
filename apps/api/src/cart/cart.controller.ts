import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Market } from '../market/market.decorator';
import type { MarketRecord } from '../market/market.types';
import { CartService } from './cart.service';
import { PriceCartBodySchema } from './dto/price-cart.body';
import type { PriceCartBody } from './dto/price-cart.body';

@Controller('cart')
export class CartController {
  constructor(private readonly cart: CartService) {}

  @Post('price')
  @HttpCode(200)
  price(
    @Market() market: MarketRecord,
    @Body(new ZodValidationPipe(PriceCartBodySchema)) body: PriceCartBody,
  ) {
    return this.cart.price(market, body);
  }
}
