import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Ip,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { STOCK_ADJUSTMENT_REASONS } from '@kapda/catalog';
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
import { StockAdjustmentsService } from './stock-adjustments.service';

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

const AdjustmentBodySchema = z.object({
  variantId: z.string().uuid(),
  delta: z
    .number()
    .int()
    .min(-1_000_000)
    .max(1_000_000)
    .refine((d) => d !== 0, 'Zero changes nothing'),
  reason: z.enum(STOCK_ADJUSTMENT_REASONS),
  note: z.string().trim().min(1).max(500).optional(),
});
type AdjustmentBody = z.infer<typeof AdjustmentBodySchema>;
const AdjustmentListQuerySchema = z.object({
  status: z.enum(['applied', 'pending', 'approved', 'rejected']).optional(),
});
const DecisionNoteSchema = z.object({ note: z.string().trim().min(1).max(500) });

/** Stock per variant in the market's warehouse, and its bin and reorder settings (T5.3b). */
@Controller('admin/inventory')
@UseGuards(AuthGuard, RolesGuard)
@Roles('warehouse', 'admin')
export class AdminInventoryController {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    private readonly inventory: InventoryService,
    private readonly audit: AuditService,
    private readonly adjustments: StockAdjustmentsService,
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

  /** A manual adjustment with a reason; applied at once or held for a second admin (STK-7). */
  @Post('adjustments')
  @HttpCode(201)
  requestAdjustment(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Market() market: MarketRecord,
    @Body(new ZodValidationPipe(AdjustmentBodySchema)) body: AdjustmentBody,
  ) {
    return this.adjustments.request(market, body, { id: user.id, ip });
  }

  @Get('adjustments')
  listAdjustments(
    @Market() market: MarketRecord,
    @Query(new ZodValidationPipe(AdjustmentListQuerySchema))
    query: { status?: 'applied' | 'pending' | 'approved' | 'rejected' },
  ) {
    return this.adjustments.list(market, query.status);
  }

  @Post('adjustments/:id/approve')
  @HttpCode(200)
  @Roles('admin')
  approveAdjustment(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Market() market: MarketRecord,
    @Param('id', new ZodValidationPipe(Uuid)) id: string,
  ) {
    return this.adjustments.approve(market, id, { id: user.id, ip });
  }

  @Post('adjustments/:id/reject')
  @HttpCode(200)
  @Roles('admin')
  rejectAdjustment(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Market() market: MarketRecord,
    @Param('id', new ZodValidationPipe(Uuid)) id: string,
    @Body(new ZodValidationPipe(DecisionNoteSchema)) body: { note: string },
  ) {
    return this.adjustments.reject(market, id, body.note, { id: user.id, ip });
  }
}
