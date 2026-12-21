import { Controller, Get, Ip, Query } from '@nestjs/common';

import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Market } from '../market/market.decorator';
import type { MarketRecord } from '../market/market.types';
import { ServiceabilityQuerySchema } from './dto/serviceability.query';
import type { ServiceabilityQueryDto } from './dto/serviceability.query';
import { ServiceabilityService } from './serviceability.service';

@Controller('serviceability')
export class ServiceabilityController {
  constructor(private readonly serviceability: ServiceabilityService) {}

  /** Can we deliver there, when, and is cash on delivery on? `postal=` or `region=` per market. */
  @Get()
  check(
    @Market() market: MarketRecord,
    @Ip() ip: string,
    @Query(new ZodValidationPipe(ServiceabilityQuerySchema)) query: ServiceabilityQueryDto,
  ) {
    return this.serviceability.check(market, query, ip);
  }
}
