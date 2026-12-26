import { Module } from '@nestjs/common';

import { MarketContext } from './market-context';
import { MarketController } from './market.controller';
import { MarketsRepository } from './markets.repository';

@Module({
  controllers: [MarketController],
  providers: [MarketsRepository, MarketContext],
  exports: [MarketsRepository, MarketContext],
})
export class MarketModule {}
