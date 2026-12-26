import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { AdminMarketController } from './admin-market.controller';
import { MarketSettingsService } from './market-settings.service';
import { MarketModule } from './market.module';

/** Kept apart from MarketModule, which every request path depends on, so the guards do not join that graph. */
@Module({
  imports: [AuthModule, MarketModule, UsersModule],
  controllers: [AdminMarketController],
  providers: [MarketSettingsService],
})
export class AdminMarketModule {}
