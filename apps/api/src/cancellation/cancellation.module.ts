import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { CheckoutModule } from '../checkout/checkout.module';
import { CourierModule } from '../courier/courier.module';
import { InventoryModule } from '../inventory/inventory.module';
import { OrdersModule } from '../orders/orders.module';
import { RefundsModule } from '../refunds/refunds.module';
import { UsersModule } from '../users/users.module';
import { AdminOrdersController } from './admin-orders.controller';
import { CancelController } from './cancel.controller';
import { CancellationService } from './cancellation.service';

@Module({
  imports: [
    AuthModule,
    CheckoutModule,
    CourierModule,
    InventoryModule,
    OrdersModule,
    RefundsModule,
    UsersModule,
  ],
  controllers: [CancelController, AdminOrdersController],
  providers: [CancellationService],
  exports: [CancellationService],
})
export class CancellationModule {}
