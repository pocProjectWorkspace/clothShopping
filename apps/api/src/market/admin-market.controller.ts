import { Body, Controller, Get, Ip, Patch, UseGuards } from '@nestjs/common';
import { z } from 'zod';

import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import type { AuthenticatedUser } from '../auth/auth.guard';
import { Roles } from '../auth/roles';
import { RolesGuard } from '../auth/roles.guard';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Market } from './market.decorator';
import type { MarketRecord } from './market.types';
import { MarketSettingsService } from './market-settings.service';

const Money = z.number().int().min(0).max(1_000_000_000_000);
const PatchSchema = z
  .object({
    deliveryFee: Money.optional(),
    freeDeliveryThreshold: Money.optional(),
    returnWindowDays: z.number().int().min(0).max(90).optional(),
    codAvailable: z.boolean().optional(),
    codMaxOrderValue: Money.nullable().optional(),
    codExcludedLocations: z.array(z.string().trim().min(1).max(60)).max(500).optional(),
    deliveryDaysMin: z.number().int().min(0).max(60).optional(),
    deliveryDaysMax: z.number().int().min(0).max(60).optional(),
  })
  .refine((b) => Object.keys(b).length > 0, 'Nothing to change')
  .refine(
    (b) =>
      b.deliveryDaysMin === undefined ||
      b.deliveryDaysMax === undefined ||
      b.deliveryDaysMin <= b.deliveryDaysMax,
    'The delivery window must start before it ends',
  );

/** Admins read and change the request market's fees and switches (ADM-1). */
@Controller('admin/market')
@UseGuards(AuthGuard, RolesGuard)
@Roles('admin')
export class AdminMarketController {
  constructor(private readonly settings: MarketSettingsService) {}

  @Get()
  @Roles('admin', 'catalogue')
  get(@Market() market: MarketRecord) {
    return this.settings.get(market);
  }

  @Patch()
  update(
    @Market() market: MarketRecord,
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Body(new ZodValidationPipe(PatchSchema)) body: z.infer<typeof PatchSchema>,
  ) {
    return this.settings.update(market, body, { id: user.id, ip });
  }
}
