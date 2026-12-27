import { Controller, Get, Inject, Ip, Query } from '@nestjs/common';

import { RateLimitService } from '../common/rate-limit.service';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { APP_CONFIG } from '../config/config';
import type { AppConfig } from '../config/config';
import { Market } from '../market/market.decorator';
import type { MarketRecord } from '../market/market.types';
import { SearchQuerySchema, SuggestQuerySchema } from './dto/search.query';
import type { SearchQuery, SuggestQuery } from './dto/search.query';
import { SearchService } from './search.service';

@Controller('search')
export class SearchController {
  constructor(
    private readonly search: SearchService,
    private readonly rateLimit: RateLimitService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Search and suggestions share one budget per client address (docs/07 7.4). */
  private limit(ip: string) {
    return this.rateLimit.enforce(`search:ip:${ip}`, this.config.rateLimits.searchPerMinute, 60);
  }

  @Get()
  async find(
    @Market() market: MarketRecord,
    @Ip() ip: string,
    @Query(new ZodValidationPipe(SearchQuerySchema)) query: SearchQuery,
  ) {
    await this.limit(ip);
    return this.search.search(market, query);
  }

  @Get('suggest')
  async suggest(
    @Market() market: MarketRecord,
    @Ip() ip: string,
    @Query(new ZodValidationPipe(SuggestQuerySchema)) query: SuggestQuery,
  ) {
    await this.limit(ip);
    return this.search.suggest(market, query);
  }
}
