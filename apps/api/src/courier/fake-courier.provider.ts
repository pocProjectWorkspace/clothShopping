import { Injectable } from '@nestjs/common';

import { locationKey } from './courier.provider';
import type {
  CourierProvider,
  ServiceabilityAnswer,
  ServiceabilityQuery,
} from './courier.provider';

/**
 * Deterministic stand-in for tests and local development: a location key ending in 000 is not
 * served, one ending in 9 has no COD, everything else ships in the market's lead time.
 */
@Injectable()
export class FakeCourierProvider implements CourierProvider {
  readonly name = 'fake';
  readonly calls: ServiceabilityQuery[] = [];

  async checkServiceability(query: ServiceabilityQuery): Promise<ServiceabilityAnswer> {
    this.calls.push(query);
    const key = locationKey(query.location);
    if (key.endsWith('000')) {
      return { serviceable: false, codAvailable: false, etaDays: null, courier: this.name };
    }
    return {
      serviceable: true,
      codAvailable: !key.endsWith('9'),
      etaDays: query.fallbackEtaDays,
      courier: this.name,
    };
  }
}
