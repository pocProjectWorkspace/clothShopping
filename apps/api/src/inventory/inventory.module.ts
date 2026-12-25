import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { AdminInventoryController } from './admin-inventory.controller';
import { InventoryService } from './inventory.service';
import { StockAdjustmentsService } from './stock-adjustments.service';
import { AdminInventoryReportsController } from './admin-inventory-reports.controller';
import { AdminPurchasingController } from './admin-purchasing.controller';
import { GoodsReceiptsService } from './goods-receipts.service';
import { InventoryReportsService } from './inventory-reports.service';
import { PurchasingService } from './purchasing.service';
import { SalesReportService } from './sales-report.service';
import { StockCountsService } from './stock-counts.service';

@Module({
  imports: [AuthModule, UsersModule],
  controllers: [
    AdminInventoryController,
    AdminPurchasingController,
    AdminInventoryReportsController,
  ],
  providers: [
    InventoryService,
    StockAdjustmentsService,
    StockCountsService,
    PurchasingService,
    GoodsReceiptsService,
    InventoryReportsService,
    SalesReportService,
  ],
  exports: [InventoryService],
})
export class InventoryModule {}
