import { Module } from '@nestjs/common';

import { CartModule } from './cart/cart.module';
import { CatalogueModule } from './catalogue/catalogue.module';
import { ConfigModule } from './config/config.module';
import { HealthModule } from './health/health.module';

@Module({ imports: [ConfigModule, HealthModule, CatalogueModule, CartModule] })
export class AppModule {}
