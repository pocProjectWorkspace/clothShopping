import { BadRequestException, Controller, Get, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';

import { AuthGuard } from '../auth/auth.guard';
import { Roles } from '../auth/roles';
import { RolesGuard } from '../auth/roles.guard';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { STOCK_MOVEMENT_TYPES } from '../db/schema';
import { Market } from '../market/market.decorator';
import type { MarketRecord } from '../market/market.types';
import { InventoryReportsService, parseDay } from './inventory-reports.service';

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Dates are YYYY-MM-DD');
const RangeSchema = z.object({ from: Day.optional(), to: Day.optional() });
const MovementsQuerySchema = RangeSchema.extend({ type: z.enum(STOCK_MOVEMENT_TYPES).optional() });
const SlowMoversQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(730).default(60),
});

/** Inventory reports (STK-12): finance and the warehouse read them, admins too. */
@Controller('admin/reports')
@UseGuards(AuthGuard, RolesGuard)
@Roles('finance', 'warehouse', 'admin')
export class AdminInventoryReportsController {
  constructor(private readonly reports: InventoryReportsService) {}

  @Get('stock')
  stock(@Market() market: MarketRecord) {
    return this.reports.stock(market);
  }

  /** Inclusive UTC days; defaults to the last 30. */
  @Get('movements')
  movements(
    @Market() market: MarketRecord,
    @Query(new ZodValidationPipe(MovementsQuerySchema)) query: z.infer<typeof MovementsQuerySchema>,
  ) {
    const { from, to } = range(query);
    return this.reports.movements(market, from, to, query.type);
  }

  @Get('slow-movers')
  slowMovers(
    @Market() market: MarketRecord,
    @Query(new ZodValidationPipe(SlowMoversQuerySchema))
    query: z.infer<typeof SlowMoversQuerySchema>,
  ) {
    return this.reports.slowMovers(market, query.days);
  }

  @Get('sell-through')
  sellThrough(
    @Market() market: MarketRecord,
    @Query(new ZodValidationPipe(RangeSchema)) query: z.infer<typeof RangeSchema>,
  ) {
    const { from, to } = range(query);
    return this.reports.sellThrough(market, from, to);
  }

  @Get('ageing')
  ageing(@Market() market: MarketRecord) {
    return this.reports.ageing(market);
  }
}

function range(query: { from?: string | undefined; to?: string | undefined }): {
  from: Date;
  to: Date;
} {
  const to = query.to ? parseDay(query.to) : new Date();
  const from = query.from ? parseDay(query.from) : new Date(to.getTime() - 30 * 86_400_000);
  if (from > to) throw new BadRequestException('from must not be after to');
  return { from, to };
}
