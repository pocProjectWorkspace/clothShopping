import { Module } from '@nestjs/common';
import type { MarketCode } from '@kapda/catalog';

import { APP_CONFIG } from '../config/config';
import type { AppConfig } from '../config/config';
import { COURIER_PROVIDERS } from './courier.provider';
import type { CourierProvider, CourierProviders } from './courier.provider';
import { FakeCourierProvider } from './fake-courier.provider';
import { ShiprocketCourierProvider } from './shiprocket-courier.provider';
import { UaeCourierProvider } from './uae-courier.provider';

export function buildCourierProviders(
  config: AppConfig,
  fake: FakeCourierProvider,
): CourierProviders {
  if (config.courier.mode === 'fake') {
    return { for: () => fake, byName: (name) => (name === fake.name ? fake : null) };
  }
  const live: Record<MarketCode, CourierProvider> = {
    IN: new ShiprocketCourierProvider(config.courier.shiprocket!),
    AE: new UaeCourierProvider(config.courier.uae!),
  };
  return {
    for: (market) => live[market],
    byName: (name) => Object.values(live).find((p) => p.name === name) ?? null,
  };
}

@Module({
  providers: [
    FakeCourierProvider,
    {
      provide: COURIER_PROVIDERS,
      inject: [APP_CONFIG, FakeCourierProvider],
      useFactory: buildCourierProviders,
    },
  ],
  exports: [COURIER_PROVIDERS, FakeCourierProvider],
})
export class CourierModule {}
