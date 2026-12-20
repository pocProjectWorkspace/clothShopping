import { Module } from '@nestjs/common';
import type { MiddlewareConsumer, NestModule } from '@nestjs/common';

import { CartModule } from './cart/cart.module';
import { CatalogueModule } from './catalogue/catalogue.module';
import { ConfigModule } from './config/config.module';
import { DbModule } from './db/db.module';
import { HealthModule } from './health/health.module';
import { MarketMiddleware } from './market/market.middleware';
import { MarketModule } from './market/market.module';

@Module({
  imports: [ConfigModule, DbModule, MarketModule, HealthModule, CatalogueModule, CartModule],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // Health has no market; everything else is resolved once here.
    consumer.apply(MarketMiddleware).exclude('health').forRoutes('*path');
  }
}
