import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type {
  StockAdjustmentReason,
  StockAdjustmentStatus,
  StockAdjustmentView,
} from '@kapda/catalog';
import { and, desc, eq } from 'drizzle-orm';

import { AuditService } from '../audit/audit.service';
import { CatalogueEvents } from '../catalogue/catalogue.events';
import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { products, stockAdjustments, stockLevels, variants } from '../db/schema';
import type { StockAdjustmentRow } from '../db/schema';
import { uuidv7 } from '../db/uuid';
import type { MarketRecord } from '../market/market.types';
import type { Tx } from '../orders/orders.service';
import { InventoryService, SoldOutError } from './inventory.service';

export interface Actor {
  id: string;
  ip?: string | undefined;
}

/**
 * Manual stock adjustments with a reason (STK-7). Below the market's approval value and unit count
 * they apply immediately; otherwise they wait for a different admin, whose id lands on the movement.
 */
@Injectable()
export class StockAdjustmentsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    private readonly inventory: InventoryService,
    private readonly audit: AuditService,
    private readonly events: CatalogueEvents,
  ) {}

  async request(
    market: MarketRecord,
    input: {
      variantId: string;
      delta: number;
      reason: StockAdjustmentReason;
      note?: string | undefined;
    },
    actor: Actor,
  ): Promise<StockAdjustmentView> {
    const warehouse = await this.inventory.warehouseFor(market.code);
    const variant = await this.variant(input.variantId);
    const [level] = await this.db
      .select({ avgCost: stockLevels.avgCost })
      .from(stockLevels)
      .where(
        and(eq(stockLevels.variantId, input.variantId), eq(stockLevels.warehouseId, warehouse.id)),
      );
    const units = Math.abs(input.delta);
    const value = units * (level?.avgCost ?? 0);
    const needsApproval =
      (market.stockApprovalValue > 0 && value >= market.stockApprovalValue) ||
      (market.stockApprovalUnits > 0 && units >= market.stockApprovalUnits);
    const id = uuidv7();
    await this.db.transaction(async (tx) => {
      await tx.insert(stockAdjustments).values({
        id,
        warehouseId: warehouse.id,
        variantId: input.variantId,
        delta: input.delta,
        reason: input.reason,
        note: input.note ?? null,
        value,
        status: needsApproval ? 'pending' : 'applied',
        requestedBy: actor.id,
      });
      if (!needsApproval) await this.apply(tx, warehouse.id, input, actor.id, null);
      await this.audit.record(
        {
          actorId: actor.id,
          action: needsApproval ? 'stock.adjustment.request' : 'stock.adjustment.apply',
          entity: 'stock_adjustment',
          entityId: id,
          after: { variantId: input.variantId, delta: input.delta, reason: input.reason, value },
          ip: actor.ip,
        },
        tx,
      );
    });
    if (!needsApproval) await this.events.productChanged(variant.productId);
    return this.get(market, id);
  }

  async list(
    market: MarketRecord,
    status: StockAdjustmentStatus | undefined,
  ): Promise<{ items: StockAdjustmentView[] }> {
    const warehouse = await this.inventory.warehouseFor(market.code);
    const where = status
      ? and(eq(stockAdjustments.warehouseId, warehouse.id), eq(stockAdjustments.status, status))
      : eq(stockAdjustments.warehouseId, warehouse.id);
    const rows = await this.rows()
      .where(where)
      .orderBy(desc(stockAdjustments.createdAt))
      .limit(200);
    return { items: rows.map((r) => toView(r, market)) };
  }

  async get(market: MarketRecord, id: string): Promise<StockAdjustmentView> {
    const [row] = await this.rows().where(eq(stockAdjustments.id, id));
    if (!row) throw new NotFoundException('Adjustment not found');
    return toView(row, market);
  }

  /** A different admin signs off; the units move and the movement records who approved. */
  async approve(market: MarketRecord, id: string, actor: Actor): Promise<StockAdjustmentView> {
    await this.decide(id, actor, async (tx, row) => {
      await this.apply(
        tx,
        row.warehouseId,
        {
          variantId: row.variantId,
          delta: row.delta,
          reason: row.reason,
          note: row.note ?? undefined,
        },
        row.requestedBy,
        actor.id,
      );
      return { status: 'approved' as const, decisionNote: null };
    });
    const row = (await this.rows().where(eq(stockAdjustments.id, id)))[0]!;
    await this.events.productChanged(row.productId);
    return this.get(market, id);
  }

  async reject(
    market: MarketRecord,
    id: string,
    note: string,
    actor: Actor,
  ): Promise<StockAdjustmentView> {
    await this.decide(id, actor, async () => ({ status: 'rejected' as const, decisionNote: note }));
    return this.get(market, id);
  }

  private async decide(
    id: string,
    actor: Actor,
    outcome: (
      tx: Tx,
      row: StockAdjustmentRow,
    ) => Promise<{ status: 'approved' | 'rejected'; decisionNote: string | null }>,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(stockAdjustments)
        .where(eq(stockAdjustments.id, id))
        .for('update');
      if (!row) throw new NotFoundException('Adjustment not found');
      if (row.status !== 'pending')
        throw new ConflictException('This adjustment has already been decided');
      if (row.requestedBy === actor.id) {
        throw new ConflictException('Someone else must approve an adjustment you requested');
      }
      const result = await outcome(tx, row);
      await tx
        .update(stockAdjustments)
        .set({
          status: result.status,
          decidedBy: actor.id,
          decisionNote: result.decisionNote,
          decidedAt: new Date(),
        })
        .where(eq(stockAdjustments.id, id));
      await this.audit.record(
        {
          actorId: actor.id,
          action: `stock.adjustment.${result.status}`,
          entity: 'stock_adjustment',
          entityId: id,
          before: { status: 'pending' },
          after: { status: result.status, note: result.decisionNote, delta: row.delta },
          ip: actor.ip,
        },
        tx,
      );
    });
  }

  private async apply(
    tx: Tx,
    warehouseId: string,
    input: { variantId: string; delta: number; reason: string; note?: string | undefined },
    actorId: string,
    approvedBy: string | null,
  ): Promise<void> {
    try {
      await this.inventory.adjust(tx, {
        warehouseId,
        variantId: input.variantId,
        delta: input.delta,
        reason: input.reason,
        actorId,
        approvedBy,
      });
    } catch (err) {
      if (err instanceof SoldOutError) {
        throw new ConflictException('Stock cannot go below what open orders have reserved');
      }
      throw err;
    }
  }

  private async variant(variantId: string): Promise<{ productId: string }> {
    const [row] = await this.db
      .select({ productId: variants.productId })
      .from(variants)
      .where(eq(variants.id, variantId));
    if (!row) throw new NotFoundException('Variant not found');
    return row;
  }

  private rows() {
    return this.db
      .select({
        adjustment: stockAdjustments,
        sku: variants.sku,
        size: variants.size,
        colour: variants.colour,
        productId: products.id,
        productTitle: products.title,
      })
      .from(stockAdjustments)
      .innerJoin(variants, eq(variants.id, stockAdjustments.variantId))
      .innerJoin(products, eq(products.id, variants.productId))
      .$dynamic();
  }
}

function toView(
  row: {
    adjustment: StockAdjustmentRow;
    sku: string;
    size: string;
    colour: string;
    productTitle: string;
  },
  market: MarketRecord,
): StockAdjustmentView {
  const a = row.adjustment;
  return {
    id: a.id,
    variantId: a.variantId,
    sku: row.sku,
    productTitle: row.productTitle,
    size: row.size,
    colour: row.colour,
    delta: a.delta,
    reason: a.reason,
    note: a.note,
    value: a.value,
    currency: market.currency,
    status: a.status,
    requestedBy: a.requestedBy,
    decidedBy: a.decidedBy,
    decisionNote: a.decisionNote,
    createdAt: a.createdAt.toISOString(),
    decidedAt: a.decidedAt?.toISOString() ?? null,
  };
}
