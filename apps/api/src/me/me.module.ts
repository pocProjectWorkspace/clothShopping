import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { CatalogueModule } from '../catalogue/catalogue.module';
import { UsersModule } from '../users/users.module';
import { AccountService } from './account.service';
import { AddressesService } from './addresses.service';
import { MeController } from './me.controller';
import { WishlistService } from './wishlist.service';

@Module({
  imports: [AuthModule, UsersModule, CatalogueModule],
  controllers: [MeController],
  providers: [AddressesService, AccountService, WishlistService],
  exports: [AddressesService],
})
export class MeModule {}
