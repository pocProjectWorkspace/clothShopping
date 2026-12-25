import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';

import { AuthGuard } from '../auth/auth.guard';
import { Roles } from '../auth/roles';
import { RolesGuard } from '../auth/roles.guard';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Market } from '../market/market.decorator';
import type { MarketRecord } from '../market/market.types';
import { StockAlertsService } from './stock-alerts.service';

const QuerySchema = z.object({ status: z.enum(['open', 'resolved']).default('open') });

/** Low-stock and out-of-stock alerts for the market's warehouse (STK-10). */
@Controller('admin/inventory')
@UseGuards(AuthGuard, RolesGuard)
@Roles('warehouse', 'admin')
export class AdminStockAlertsController {
  constructor(private readonly alerts: StockAlertsService) {}

  @Get('alerts')
  list(
    @Market() market: MarketRecord,
    @Query(new ZodValidationPipe(QuerySchema)) query: z.infer<typeof QuerySchema>,
  ) {
    return this.alerts.list(market, query.status);
  }
}
