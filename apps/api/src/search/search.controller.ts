import { Controller, Get, Query } from '@nestjs/common';

import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Market } from '../market/market.decorator';
import type { MarketRecord } from '../market/market.types';
import { SearchQuerySchema, SuggestQuerySchema } from './dto/search.query';
import type { SearchQuery, SuggestQuery } from './dto/search.query';
import { SearchService } from './search.service';

@Controller('search')
export class SearchController {
  constructor(private readonly search: SearchService) {}

  @Get()
  find(
    @Market() market: MarketRecord,
    @Query(new ZodValidationPipe(SearchQuerySchema)) query: SearchQuery,
  ) {
    return this.search.search(market, query);
  }

  @Get('suggest')
  suggest(
    @Market() market: MarketRecord,
    @Query(new ZodValidationPipe(SuggestQuerySchema)) query: SuggestQuery,
  ) {
    return this.search.suggest(market, query);
  }
}
