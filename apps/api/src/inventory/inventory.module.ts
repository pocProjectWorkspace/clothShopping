import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { AdminInventoryController } from './admin-inventory.controller';
import { InventoryService } from './inventory.service';
import { StockAdjustmentsService } from './stock-adjustments.service';
import { StockCountsService } from './stock-counts.service';

@Module({
  imports: [AuthModule, UsersModule],
  controllers: [AdminInventoryController],
  providers: [InventoryService, StockAdjustmentsService, StockCountsService],
  exports: [InventoryService],
})
export class InventoryModule {}
