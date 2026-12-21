import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { CatalogueModule } from '../catalogue/catalogue.module';
import { CouponsModule } from '../coupons/coupons.module';
import { CartStore } from './cart-store';
import { CartController } from './cart.controller';
import { CartService } from './cart.service';

@Module({
  imports: [CatalogueModule, AuthModule, CouponsModule],
  controllers: [CartController],
  providers: [CartService, CartStore],
  exports: [CartService],
})
export class CartModule {}
