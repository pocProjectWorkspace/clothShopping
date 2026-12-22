import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { FulfilmentModule } from '../fulfilment/fulfilment.module';
import { InventoryModule } from '../inventory/inventory.module';
import { OrdersModule } from '../orders/orders.module';
import { UsersModule } from '../users/users.module';
import { AdminReturnsController } from './admin-returns.controller';
import { AdminReturnsService } from './admin-returns.service';
import { ReturnsController } from './returns.controller';
import { ReturnsService } from './returns.service';

@Module({
  imports: [AuthModule, FulfilmentModule, InventoryModule, OrdersModule, UsersModule],
  controllers: [ReturnsController, AdminReturnsController],
  providers: [ReturnsService, AdminReturnsService],
  exports: [ReturnsService],
})
export class ReturnsModule {}
