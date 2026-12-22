import { Module } from '@nestjs/common';
import type { MarketCode } from '@kapda/catalog';

import { AuthModule } from '../auth/auth.module';
import { APP_CONFIG } from '../config/config';
import type { AppConfig } from '../config/config';
import { InventoryModule } from '../inventory/inventory.module';
import { InvoicesModule } from '../invoices/invoices.module';
import { OrdersModule } from '../orders/orders.module';
import { FakePaymentProvider } from './fake-payment.provider';
import { PaymentTimeoutService } from './payment-timeout.service';
import { PAYMENT_PROVIDERS } from './payment.provider';
import type { PaymentProvider, PaymentProviders } from './payment.provider';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { RazorpayPaymentProvider } from './razorpay-payment.provider';
import { UaePaymentProvider } from './uae-payment.provider';
import { WebhooksController } from './webhooks.controller';

export function buildPaymentProviders(
  config: AppConfig,
  fake: FakePaymentProvider,
): PaymentProviders {
  if (config.payments.mode === 'fake') {
    return { for: () => fake, byName: (name) => (name === fake.name ? fake : null) };
  }
  const live: Record<MarketCode, PaymentProvider> = {
    IN: new RazorpayPaymentProvider(config.payments.razorpay!),
    AE: new UaePaymentProvider(config.payments.uae!),
  };
  const byName = new Map<string, PaymentProvider>(Object.values(live).map((p) => [p.name, p]));
  return { for: (market) => live[market], byName: (name) => byName.get(name) ?? null };
}

@Module({
  imports: [AuthModule, InventoryModule, InvoicesModule, OrdersModule],
  controllers: [PaymentsController, WebhooksController],
  providers: [
    FakePaymentProvider,
    {
      provide: PAYMENT_PROVIDERS,
      inject: [APP_CONFIG, FakePaymentProvider],
      useFactory: buildPaymentProviders,
    },
    PaymentsService,
    PaymentTimeoutService,
  ],
  exports: [PAYMENT_PROVIDERS, FakePaymentProvider, PaymentsService, PaymentTimeoutService],
})
export class PaymentsModule {}
