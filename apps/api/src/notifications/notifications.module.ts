import { Module } from '@nestjs/common';
import type { MarketCode } from '@kapda/catalog';

import { APP_CONFIG } from '../config/config';
import type { AppConfig } from '../config/config';
import { OrdersModule } from '../orders/orders.module';
import { SmsModule } from '../sms/sms.module';
import {
  EMAIL_PROVIDERS,
  FakeEmailProvider,
  FakePushProvider,
  FakeWhatsAppProvider,
  NoPushProvider,
  PUSH_PROVIDERS,
  WHATSAPP_PROVIDERS,
} from './channels';
import type { ChannelProviders, EmailProvider, PushProvider, WhatsAppProvider } from './channels';
import { HttpEmailProvider, Msg91WhatsAppProvider, UaeWhatsAppProvider } from './live-channels';
import { NotificationsService } from './notifications.service';

export function buildWhatsAppProviders(
  config: AppConfig,
  fake: FakeWhatsAppProvider,
): ChannelProviders<WhatsAppProvider> {
  const { whatsapp } = config.notifications;
  if (whatsapp.mode === 'fake') return { for: () => fake };
  const live: Record<MarketCode, WhatsAppProvider> = {
    IN: new Msg91WhatsAppProvider(whatsapp.msg91!),
    AE: new UaeWhatsAppProvider(whatsapp.uae!),
  };
  return { for: (market) => live[market] };
}

/** One email endpoint per deployment, and each deployment serves one market's region. */
export function buildEmailProviders(
  config: AppConfig,
  fake: FakeEmailProvider,
): ChannelProviders<EmailProvider> {
  const { email } = config.notifications;
  if (email.mode === 'fake') return { for: () => fake };
  const live = new HttpEmailProvider(email.http!);
  return { for: () => live };
}

export function buildPushProviders(
  config: AppConfig,
  fake: FakePushProvider,
): ChannelProviders<PushProvider> {
  if (config.notifications.push.mode === 'fake') return { for: () => fake };
  const off = new NoPushProvider();
  return { for: () => off };
}

@Module({
  imports: [OrdersModule, SmsModule],
  providers: [
    FakeWhatsAppProvider,
    FakeEmailProvider,
    FakePushProvider,
    {
      provide: WHATSAPP_PROVIDERS,
      inject: [APP_CONFIG, FakeWhatsAppProvider],
      useFactory: buildWhatsAppProviders,
    },
    {
      provide: EMAIL_PROVIDERS,
      inject: [APP_CONFIG, FakeEmailProvider],
      useFactory: buildEmailProviders,
    },
    {
      provide: PUSH_PROVIDERS,
      inject: [APP_CONFIG, FakePushProvider],
      useFactory: buildPushProviders,
    },
    NotificationsService,
  ],
  exports: [
    NotificationsService,
    FakeWhatsAppProvider,
    FakeEmailProvider,
    FakePushProvider,
    EMAIL_PROVIDERS,
  ],
})
export class NotificationsModule {}
