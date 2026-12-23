import { Body, Controller, Get, Inject, Ip, Param, Put, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';

import { AuditService } from '../audit/audit.service';
import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import type { AuthenticatedUser } from '../auth/auth.guard';
import { Roles } from '../auth/roles';
import { RolesGuard } from '../auth/roles.guard';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { Market } from '../market/market.decorator';
import type { MarketRecord } from '../market/market.types';
import { InventoryService } from './inventory.service';

const LevelsQuerySchema = z.object({
  q: z.string().trim().min(1).max(100).optional(),
  low: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});
type LevelsQuery = z.infer<typeof LevelsQuerySchema>;

const SettingsBodySchema = z
  .object({
    binLocation: z.string().trim().min(1).max(40).nullable().optional(),
    reorderPoint: z.number().int().min(0).max(1_000_000).optional(),
    reorderQty: z.number().int().min(0).max(1_000_000).optional(),
  })
  .refine((b) => Object.keys(b).length > 0, 'Nothing to change');
type SettingsBody = z.infer<typeof SettingsBodySchema>;

const Uuid = z.string().uuid();

/** Stock per variant in the market's warehouse, and its bin and reorder settings (T5.3b). */
@Controller('admin/inventory')
@UseGuards(AuthGuard, RolesGuard)
@Roles('warehouse', 'admin')
export class AdminInventoryController {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    private readonly inventory: InventoryService,
    private readonly audit: AuditService,
  ) {}

  @Get('levels')
  async levels(
    @Market() market: MarketRecord,
    @Query(new ZodValidationPipe(LevelsQuerySchema)) query: LevelsQuery,
  ) {
    const warehouse = await this.inventory.warehouseFor(market.code);
    return this.inventory.listLevels(warehouse.id, query);
  }

  @Put('levels/:variantId')
  async settings(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Market() market: MarketRecord,
    @Param('variantId', new ZodValidationPipe(Uuid)) variantId: string,
    @Body(new ZodValidationPipe(SettingsBodySchema)) body: SettingsBody,
  ) {
    const warehouse = await this.inventory.warehouseFor(market.code);
    const before = await this.inventory.levelView(warehouse.id, variantId);
    await this.db.transaction(async (tx) => {
      await this.inventory.setLevelSettings(tx, { warehouseId: warehouse.id, variantId, ...body });
      await this.audit.record(
        {
          actorId: user.id,
          action: 'stock.level.settings',
          entity: 'variant',
          entityId: variantId,
          before: {
            binLocation: before.binLocation,
            reorderPoint: before.reorderPoint,
            reorderQty: before.reorderQty,
          },
          after: body,
          ip,
        },
        tx,
      );
    });
    return this.inventory.levelView(warehouse.id, variantId);
  }
}
