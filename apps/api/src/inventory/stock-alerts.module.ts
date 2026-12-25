import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { UsersModule } from '../users/users.module';
import { AdminStockAlertsController } from './admin-stock-alerts.controller';
import { InventoryModule } from './inventory.module';
import { StockAlertsService } from './stock-alerts.service';

/**
 * Lives beside InventoryModule rather than inside it: the email providers come from
 * NotificationsModule, which already depends on orders and therefore on inventory.
 */
@Module({
  imports: [InventoryModule, NotificationsModule, AuthModule, UsersModule],
  controllers: [AdminStockAlertsController],
  providers: [StockAlertsService],
  exports: [StockAlertsService],
})
export class StockAlertsModule {}
