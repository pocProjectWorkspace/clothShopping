import { Controller, Get } from '@nestjs/common';

import { Market } from '../market/market.decorator';
import type { MarketRecord } from '../market/market.types';
import { CmsService } from './cms.service';

/** The shopper home page's content for the request market: live banners and collections. */
@Controller('home')
export class HomeController {
  constructor(private readonly cms: CmsService) {}

  @Get()
  home(@Market() market: MarketRecord) {
    return this.cms.home(market);
  }
}
