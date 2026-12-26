import { Controller, Get } from '@nestjs/common';
import { markets, marketView } from '@kapda/catalog';
import type { MarketView } from '@kapda/catalog';

import { Market } from './market.decorator';
import type { MarketRecord } from './market.types';

/** The request market's rules for shoppers (T6.1a). Public; nothing here is personal or secret. */
@Controller('market')
export class MarketController {
  @Get()
  get(@Market() market: MarketRecord): MarketView {
    return marketView(markets[market.code], {
      deliveryFee: market.deliveryFee,
      freeDeliveryThreshold: market.freeDeliveryThreshold,
      returnWindowDays: market.returnWindowDays,
      codAvailable: market.codAvailable,
      codMaxOrderValue: market.codMaxOrderValue,
      deliveryDays: { min: market.deliveryDaysMin, max: market.deliveryDaysMax },
    });
  }
}
