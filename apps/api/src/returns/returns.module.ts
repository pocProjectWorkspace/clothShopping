import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { FulfilmentModule } from '../fulfilment/fulfilment.module';
import { InvoicesModule } from '../invoices/invoices.module';
import { InventoryModule } from '../inventory/inventory.module';
import { OrdersModule } from '../orders/orders.module';
import { RefundsModule } from '../refunds/refunds.module';
import { UsersModule } from '../users/users.module';
import { AdminReturnsController } from './admin-returns.controller';
import { AdminReturnsService } from './admin-returns.service';
import { OrderClosingService } from './order-closing.service';
import { ReturnSettlementService } from './return-settlement.service';
import { ReturnsController } from './returns.controller';
import { ReturnsService } from './returns.service';

@Module({
  imports: [
    AuthModule,
    FulfilmentModule,
    InventoryModule,
    InvoicesModule,
    OrdersModule,
    RefundsModule,
    UsersModule,
  ],
  controllers: [ReturnsController, AdminReturnsController],
  providers: [ReturnsService, AdminReturnsService, ReturnSettlementService, OrderClosingService],
  exports: [ReturnsService],
})
export class ReturnsModule {}
