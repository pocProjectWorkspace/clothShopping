import { Module } from '@nestjs/common';

import { CartModule } from './cart/cart.module';
import { CatalogueModule } from './catalogue/catalogue.module';
import { ConfigModule } from './config/config.module';
import { DbModule } from './db/db.module';
import { HealthModule } from './health/health.module';
import { MarketModule } from './market/market.module';

@Module({
  imports: [ConfigModule, DbModule, MarketModule, HealthModule, CatalogueModule, CartModule],
})
export class AppModule {}
