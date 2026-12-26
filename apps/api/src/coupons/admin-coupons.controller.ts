import { Body, Controller, Get, Ip, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { z } from 'zod';

import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import type { AuthenticatedUser } from '../auth/auth.guard';
import { Roles } from '../auth/roles';
import { RolesGuard } from '../auth/roles.guard';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Market } from '../market/market.decorator';
import type { MarketRecord } from '../market/market.types';
import { CouponsService } from './coupons.service';

const Money = z.number().int().min(0).max(1_000_000_000_000);
const Instant = z.string().datetime({ offset: true });
const Base = z.object({
  value: z.number().int().min(1),
  maxDiscount: Money.nullable().optional(),
  minOrder: Money.optional(),
  startsAt: Instant.nullable().optional(),
  endsAt: Instant.nullable().optional(),
  usageLimit: z.number().int().min(1).nullable().optional(),
  perUserLimit: z.number().int().min(1).nullable().optional(),
  active: z.boolean().optional(),
});
/** A percent coupon's value is a whole percentage; a flat one's is money in minor units. */
const percentFits = (b: { kind?: 'flat' | 'percent'; value?: number }) =>
  b.kind !== 'percent' || b.value === undefined || b.value <= 100;
const CreateSchema = Base.extend({
  code: z
    .string()
    .trim()
    .min(3)
    .max(20)
    .regex(/^[A-Za-z0-9]+$/, 'Letters and digits only'),
  kind: z.enum(['flat', 'percent']),
}).refine(percentFits, { message: 'A percent coupon takes at most 100', path: ['value'] });
const PatchSchema = Base.partial().refine((b) => Object.keys(b).length > 0, 'Nothing to change');

/** Admins manage the market's coupons (ADM-1). */
@Controller('admin/coupons')
@UseGuards(AuthGuard, RolesGuard)
@Roles('admin')
export class AdminCouponsController {
  constructor(private readonly coupons: CouponsService) {}

  @Get()
  async list(@Market() market: MarketRecord) {
    return { items: await this.coupons.list(market) };
  }

  @Post()
  create(
    @Market() market: MarketRecord,
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Body(new ZodValidationPipe(CreateSchema)) body: z.infer<typeof CreateSchema>,
  ) {
    return this.coupons.create(market, body, { id: user.id, ip });
  }

  @Patch(':id')
  update(
    @Market() market: MarketRecord,
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(PatchSchema)) body: z.infer<typeof PatchSchema>,
  ) {
    return this.coupons.update(market, id, body, { id: user.id, ip });
  }
}
