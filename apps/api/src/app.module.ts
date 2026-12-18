import { Module } from '@nestjs/common';

import { CartModule } from './cart/cart.module';
import { CatalogueModule } from './catalogue/catalogue.module';
import { HealthModule } from './health/health.module';

@Module({ imports: [HealthModule, CatalogueModule, CartModule] })
export class AppModule {}
