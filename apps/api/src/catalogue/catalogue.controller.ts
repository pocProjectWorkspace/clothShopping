import { Controller, Get, NotFoundException, Param, Query } from '@nestjs/common';
import type { MarketCode } from '@kapda/catalog';

import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Market } from '../market/market.decorator';
import { CatalogueService } from './catalogue.service';
import { ListProductsQuerySchema } from './dto/list-products.query';
import type { ListProductsQuery } from './dto/list-products.query';

@Controller()
export class CatalogueController {
  constructor(private readonly catalogue: CatalogueService) {}

  @Get('categories')
  listCategories() {
    return this.catalogue.listCategories();
  }

  @Get('products')
  listProducts(
    @Market() market: MarketCode,
    @Query(new ZodValidationPipe(ListProductsQuerySchema)) query: ListProductsQuery,
  ) {
    return this.catalogue.listProducts(market, query);
  }

  @Get('products/:slug')
  async getProduct(@Market() market: MarketCode, @Param('slug') slug: string) {
    const product = await this.catalogue.getProduct(market, slug);
    if (!product) throw new NotFoundException('Product not found');
    return product;
  }
}
