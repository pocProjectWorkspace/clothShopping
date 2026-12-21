import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type { ServiceabilityView } from '@kapda/catalog';
import type Redis from 'ioredis';

import { RateLimitService } from '../common/rate-limit.service';
import { COURIER_PROVIDERS, locationKey } from '../courier/courier.provider';
import type { CourierProviders, ServiceabilityAnswer } from '../courier/courier.provider';
import type { MarketRecord } from '../market/market.types';
import { REDIS } from '../redis/redis.module';
import { isCodExcluded } from './cod-rules';
import type { ServiceabilityQueryDto } from './dto/serviceability.query';
import { deliveryWindow, resolveLocation } from './serviceability.logic';

/** Courier answers change rarely; six hours keeps partner calls to a trickle. */
const CACHE_TTL_SECONDS = 6 * 60 * 60;
const REQUESTS_PER_MINUTE = 60;

@Injectable()
export class ServiceabilityService {
  constructor(
    @Inject(COURIER_PROVIDERS) private readonly couriers: CourierProviders,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly rateLimit: RateLimitService,
  ) {}

  /** The public route: rate-limited per client, then the same lookup checkout uses. */
  async check(
    market: MarketRecord,
    query: ServiceabilityQueryDto,
    ip: string,
  ): Promise<ServiceabilityView> {
    await this.rateLimit.enforce(`svc:ip:${ip}`, REQUESTS_PER_MINUTE, 60);
    return this.lookup(market, query);
  }

  async lookup(market: MarketRecord, query: ServiceabilityQueryDto): Promise<ServiceabilityView> {
    const resolved = resolveLocation(market.addressRules, query);
    if (!resolved.ok) throw new BadRequestException(resolved.message);
    const { location } = resolved;

    const key = `svc:${market.code}:${locationKey(location)}`;
    const cached = await this.redis.get(key);
    let answer: ServiceabilityAnswer;
    if (cached) {
      answer = JSON.parse(cached) as ServiceabilityAnswer;
    } else {
      answer = await this.couriers.for(market.code).checkServiceability({
        market: market.code,
        location,
        fallbackEtaDays: { min: market.deliveryDaysMin, max: market.deliveryDaysMax },
      });
      await this.redis.set(key, JSON.stringify(answer), 'EX', CACHE_TTL_SECONDS);
    }

    const etaDays = answer.serviceable ? answer.etaDays : null;
    return {
      market: market.code,
      location,
      serviceable: answer.serviceable,
      codAvailable:
        answer.serviceable &&
        answer.codAvailable &&
        market.codAvailable &&
        !isCodExcluded(market.codExcludedLocations, location),
      codMaxOrderValue: market.codMaxOrderValue,
      etaDays,
      deliveryWindow: etaDays ? deliveryWindow(new Date(), etaDays) : null,
      courier: answer.serviceable ? answer.courier : null,
    };
  }
}
