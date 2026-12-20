import { Module } from '@nestjs/common';

import { MarketsRepository } from './markets.repository';

@Module({ providers: [MarketsRepository], exports: [MarketsRepository] })
export class MarketModule {}
