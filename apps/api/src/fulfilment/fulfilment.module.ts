import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { CourierModule } from '../courier/courier.module';
import { InventoryModule } from '../inventory/inventory.module';
import { InvoicesModule } from '../invoices/invoices.module';
import { OrdersModule } from '../orders/orders.module';
import { RefundsModule } from '../refunds/refunds.module';
import { UsersModule } from '../users/users.module';
import { CourierWebhooksController } from './courier-webhooks.controller';
import { FulfilmentController } from './fulfilment.controller';
import { FulfilmentService } from './fulfilment.service';
import { HandoverService } from './handover.service';

@Module({
  imports: [
    AuthModule,
    CourierModule,
    InventoryModule,
    InvoicesModule,
    OrdersModule,
    RefundsModule,
    UsersModule,
  ],
  controllers: [FulfilmentController, CourierWebhooksController],
  providers: [FulfilmentService, HandoverService],
  exports: [FulfilmentService],
})
export class FulfilmentModule {}
