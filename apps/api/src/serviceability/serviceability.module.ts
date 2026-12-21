import { Module } from '@nestjs/common';

import { RateLimitService } from '../common/rate-limit.service';
import { CourierModule } from '../courier/courier.module';
import { ServiceabilityController } from './serviceability.controller';
import { ServiceabilityService } from './serviceability.service';

@Module({
  imports: [CourierModule],
  controllers: [ServiceabilityController],
  providers: [ServiceabilityService, RateLimitService],
  exports: [ServiceabilityService],
})
export class ServiceabilityModule {}
