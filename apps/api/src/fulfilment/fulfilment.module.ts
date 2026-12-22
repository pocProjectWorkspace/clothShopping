import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { CourierModule } from '../courier/courier.module';
import { OrdersModule } from '../orders/orders.module';
import { UsersModule } from '../users/users.module';
import { FulfilmentController } from './fulfilment.controller';
import { FulfilmentService } from './fulfilment.service';

@Module({
  imports: [AuthModule, CourierModule, OrdersModule, UsersModule],
  controllers: [FulfilmentController],
  providers: [FulfilmentService],
  exports: [FulfilmentService],
})
export class FulfilmentModule {}
