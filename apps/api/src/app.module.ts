import { Module } from '@nestjs/common';
import type { MiddlewareConsumer, NestModule } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';

import { AdminModule } from './admin/admin.module';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { CancellationModule } from './cancellation/cancellation.module';
import { CartModule } from './cart/cart.module';
import { CatalogueModule } from './catalogue/catalogue.module';
import { CommonModule } from './common/common.module';
import { HttpExceptionFilter } from './common/http-exception.filter';
import { ConfigModule } from './config/config.module';
import { DbModule } from './db/db.module';
import { HealthModule } from './health/health.module';
import { LoggingModule } from './logging/logging.module';
import { MarketMiddleware } from './market/market.middleware';
import { CatalogueEventsModule } from './catalogue/catalogue.events';
import { DevModule } from './dev/dev.module';
import { DocumentsModule } from './documents/documents.module';
import { FulfilmentModule } from './fulfilment/fulfilment.module';
import { InvoicesModule } from './invoices/invoices.module';
import { CheckoutModule } from './checkout/checkout.module';
import { InventoryModule } from './inventory/inventory.module';
import { StockAlertsModule } from './inventory/stock-alerts.module';
import { CmsModule } from './cms/cms.module';
import { AdminCouponsModule } from './coupons/admin-coupons.module';
import { AdminMarketModule } from './market/admin-market.module';
import { SupportModule } from './support/support.module';
import { SyncModule } from './sync/sync.module';
import { TelemetryModule } from './telemetry/telemetry.module';
import { QueueModule } from './jobs/queue.module';
import { OrdersModule } from './orders/orders.module';
import { PaymentsModule } from './payments/payments.module';
import { ServiceabilityModule } from './serviceability/serviceability.module';
import { NotificationsModule } from './notifications/notifications.module';
import { MediaModule } from './media/media.module';
import { SearchModule } from './search/search.module';
import { MeModule } from './me/me.module';
import { MarketModule } from './market/market.module';
import { RedisModule } from './redis/redis.module';
import { RefundsModule } from './refunds/refunds.module';
import { ReturnsModule } from './returns/returns.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    ConfigModule,
    LoggingModule,
    CommonModule,
    DbModule,
    RedisModule,
    QueueModule,
    TelemetryModule,
    AuditModule,
    MarketModule,
    UsersModule,
    AuthModule,
    CatalogueEventsModule,
    MediaModule,
    SearchModule,
    ServiceabilityModule,
    OrdersModule,
    InventoryModule,
    CheckoutModule,
    PaymentsModule,
    DocumentsModule,
    InvoicesModule,
    FulfilmentModule,
    CancellationModule,
    RefundsModule,
    ReturnsModule,
    NotificationsModule,
    StockAlertsModule,
    SupportModule,
    SyncModule,
    CmsModule,
    AdminCouponsModule,
    AdminMarketModule,
    DevModule,
    MeModule,
    AdminModule,
    HealthModule,
    CatalogueModule,
    CartModule,
  ],
  providers: [{ provide: APP_FILTER, useClass: HttpExceptionFilter }],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // Health has no market; everything else is resolved once here.
    consumer.apply(MarketMiddleware).exclude('health').forRoutes('*path');
  }
}
