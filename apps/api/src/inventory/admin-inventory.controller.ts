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
import { StockCountsService } from './stock-counts.service';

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

const CountScopeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('full') }),
  z.object({ kind: z.literal('bin'), bin: z.string().trim().min(1).max(40) }),
  z.object({ kind: z.literal('category'), categoryId: z.string().uuid() }),
]);
const OpenCountBodySchema = z.object({ scope: CountScopeSchema });
const CountLinesBodySchema = z.object({
  lines: z
    .array(
      z.object({ variantId: z.string().uuid(), counted: z.number().int().min(0).max(1_000_000) }),
    )
    .min(1)
    .max(2000),
});
// A bare POST has no body at all, so the whole object is optional.
const SubmitCountBodySchema = z
  .object({ uncountedAsExpected: z.boolean().default(false) })
  .optional();
const CountListQuerySchema = z.object({
  status: z.enum(['open', 'submitted', 'approved', 'cancelled']).optional(),
});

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
    private readonly counts: StockCountsService,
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

  /** Opens a full, bin or category count with a line per SKU (STK-8). */
  @Post('counts')
  @HttpCode(201)
  openCount(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Market() market: MarketRecord,
    @Body(new ZodValidationPipe(OpenCountBodySchema)) body: z.infer<typeof OpenCountBodySchema>,
  ) {
    return this.counts.open(market, body.scope, { id: user.id, ip });
  }

  @Get('counts')
  listCounts(
    @Market() market: MarketRecord,
    @Query(new ZodValidationPipe(CountListQuerySchema)) query: z.infer<typeof CountListQuerySchema>,
  ) {
    return this.counts.list(market, query.status);
  }

  @Get('counts/:id')
  getCount(@Param('id', new ZodValidationPipe(Uuid)) id: string) {
    return this.counts.get(id);
  }

  @Put('counts/:id/lines')
  enterCount(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Param('id', new ZodValidationPipe(Uuid)) id: string,
    @Body(new ZodValidationPipe(CountLinesBodySchema)) body: z.infer<typeof CountLinesBodySchema>,
  ) {
    return this.counts.enter(id, body.lines, { id: user.id, ip });
  }

  @Post('counts/:id/submit')
  @HttpCode(200)
  submitCount(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Param('id', new ZodValidationPipe(Uuid)) id: string,
    @Body(new ZodValidationPipe(SubmitCountBodySchema)) body: z.infer<typeof SubmitCountBodySchema>,
  ) {
    return this.counts.submit(id, body?.uncountedAsExpected ?? false, { id: user.id, ip });
  }

  @Post('counts/:id/approve')
  @HttpCode(200)
  @Roles('admin')
  approveCount(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Param('id', new ZodValidationPipe(Uuid)) id: string,
  ) {
    return this.counts.approve(id, { id: user.id, ip });
  }

  @Post('counts/:id/cancel')
  @HttpCode(200)
  cancelCount(
    @CurrentUser() user: AuthenticatedUser,
    @Ip() ip: string,
    @Param('id', new ZodValidationPipe(Uuid)) id: string,
  ) {
    return this.counts.cancel(id, { id: user.id, ip });
  }
}
