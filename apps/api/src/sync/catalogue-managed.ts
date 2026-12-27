import { ConflictException } from '@nestjs/common';

import type { AppConfig } from '../config/config';

export const CATALOGUE_MANAGED_ELSEWHERE = 'catalogue_managed_elsewhere';

/**
 * On a sync target the shared catalogue (products, variants, images) arrives from the source
 * stack; staff here only switch products on for their market and price them (T6.4b).
 */
export function assertCatalogueEditable(config: AppConfig): void {
  if (config.catalogueSync.role !== 'target') return;
  throw new ConflictException({
    statusCode: 409,
    message: 'The catalogue is managed in the source market and arrives here automatically',
    reason: CATALOGUE_MANAGED_ELSEWHERE,
  });
}
