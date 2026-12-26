import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { AdminCouponsController } from './admin-coupons.controller';
import { CouponsModule } from './coupons.module';

@Module({
  imports: [AuthModule, CouponsModule, UsersModule],
  controllers: [AdminCouponsController],
})
export class AdminCouponsModule {}
