import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { CheckoutModule } from '../checkout/checkout.module';
import { OrdersModule } from '../orders/orders.module';
import { RefundsModule } from '../refunds/refunds.module';
import { ReturnsModule } from '../returns/returns.module';
import { UsersModule } from '../users/users.module';
import { SupportOrdersController } from './support-orders.controller';
import { SupportOrdersService } from './support-orders.service';

@Module({
  imports: [AuthModule, CheckoutModule, OrdersModule, RefundsModule, ReturnsModule, UsersModule],
  controllers: [SupportOrdersController],
  providers: [SupportOrdersService],
})
export class SupportModule {}
