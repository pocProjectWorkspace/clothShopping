import { Module } from '@nestjs/common';
import type { MarketCode } from '@kapda/catalog';

import { APP_CONFIG } from '../config/config';
import type { AppConfig } from '../config/config';
import { FakeSmsProvider } from './fake-sms.provider';
import { Msg91SmsProvider } from './msg91-sms.provider';
import { SMS_PROVIDERS } from './sms.provider';
import type { SmsProvider, SmsProviders } from './sms.provider';
import { UaeSmsProvider } from './uae-sms.provider';

export function buildSmsProviders(config: AppConfig, fake: FakeSmsProvider): SmsProviders {
  if (config.sms.mode === 'fake') return { for: () => fake };
  const live: Record<MarketCode, SmsProvider> = {
    IN: new Msg91SmsProvider(config.sms.msg91!),
    AE: new UaeSmsProvider(config.sms.uae!),
  };
  return { for: (market) => live[market] };
}

@Module({
  providers: [
    FakeSmsProvider,
    {
      provide: SMS_PROVIDERS,
      inject: [APP_CONFIG, FakeSmsProvider],
      useFactory: buildSmsProviders,
    },
  ],
  exports: [SMS_PROVIDERS, FakeSmsProvider],
})
export class SmsModule {}
