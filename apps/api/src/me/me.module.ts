import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { AccountService } from './account.service';
import { AddressesService } from './addresses.service';
import { MeController } from './me.controller';

@Module({
  imports: [AuthModule, UsersModule],
  controllers: [MeController],
  providers: [AddressesService, AccountService],
  exports: [AddressesService],
})
export class MeModule {}
