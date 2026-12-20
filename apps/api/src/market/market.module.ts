import { Module } from '@nestjs/common';

import { MarketContext } from './market-context';
import { MarketsRepository } from './markets.repository';

@Module({
  providers: [MarketsRepository, MarketContext],
  exports: [MarketsRepository, MarketContext],
})
export class MarketModule {}
