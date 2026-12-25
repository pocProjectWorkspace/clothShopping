import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  StockCountLineView,
  StockCountScope,
  StockCountStatus,
  StockCountSummaryView,
  StockCountView,
} from '@kapda/catalog';
import { and, desc, eq, inArray } from 'drizzle-orm';

import { AuditService } from '../audit/audit.service';
import { CatalogueEvents } from '../catalogue/catalogue.events';
import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { products, stockCountLines, stockCounts, stockLevels, variants } from '../db/schema';
import type { StockCountRow } from '../db/schema';
import { uuidv7 } from '../db/uuid';
import type { MarketRecord } from '../market/market.types';
import type { Tx } from '../orders/orders.service';
import { InventoryService, SoldOutError } from './inventory.service';
import type { Actor } from './stock-adjustments.service';

const MAX_LINES = 2000;

/**
 * Stock counts (STK-8): open a full, bin or category count, enter what was found, submit to see the
 * differences, and have a different admin approve so each difference becomes a `count` movement.
 */
@Injectable()
export class StockCountsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    private readonly inventory: InventoryService,
    private readonly audit: AuditService,
    private readonly events: CatalogueEvents,
  ) {}

  async open(market: MarketRecord, scope: StockCountScope, actor: Actor): Promise<StockCountView> {
    const warehouse = await this.inventory.warehouseFor(market.code);
    const candidates = await this.db
      .select({ variantId: variants.id, onHand: stockLevels.onHand, bin: stockLevels.binLocation })
      .from(variants)
      .innerJoin(products, eq(products.id, variants.productId))
      .leftJoin(
        stockLevels,
        and(eq(stockLevels.variantId, variants.id), eq(stockLevels.warehouseId, warehouse.id)),
      )
      .where(
        scope.kind === 'category'
          ? eq(products.categoryId, scope.categoryId)
          : scope.kind === 'bin'
            ? eq(stockLevels.binLocation, scope.bin)
            : undefined,
      );
    if (candidates.length === 0) throw new BadRequestException('Nothing to count in that scope');
    if (candidates.length > MAX_LINES) {
      throw new BadRequestException(`A count covers at most ${MAX_LINES} SKUs; narrow the scope`);
    }
    const id = uuidv7();
    await this.db.transaction(async (tx) => {
      await tx
        .insert(stockCounts)
        .values({ id, warehouseId: warehouse.id, scope, createdBy: actor.id });
      await tx
        .insert(stockCountLines)
        .values(
          candidates.map((c) => ({ countId: id, variantId: c.variantId, expected: c.onHand ?? 0 })),
        );
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'stock.count.open',
          entity: 'stock_count',
          entityId: id,
          after: { scope, lines: candidates.length },
          ip: actor.ip,
        },
        tx,
      );
    });
    return this.get(id);
  }

  async list(
    market: MarketRecord,
    status: StockCountStatus | undefined,
  ): Promise<{ items: StockCountSummaryView[] }> {
    const warehouse = await this.inventory.warehouseFor(market.code);
    const rows = await this.db
      .select()
      .from(stockCounts)
      .where(
        status
          ? and(eq(stockCounts.warehouseId, warehouse.id), eq(stockCounts.status, status))
          : eq(stockCounts.warehouseId, warehouse.id),
      )
      .orderBy(desc(stockCounts.createdAt))
      .limit(100);
    if (rows.length === 0) return { items: [] };
    const lines = await this.db
      .select()
      .from(stockCountLines)
      .where(
        inArray(
          stockCountLines.countId,
          rows.map((r) => r.id),
        ),
      );
    return {
      items: rows.map((row) =>
        summary(
          row,
          lines.filter((l) => l.countId === row.id),
        ),
      ),
    };
  }

  async get(id: string): Promise<StockCountView> {
    const [row] = await this.db.select().from(stockCounts).where(eq(stockCounts.id, id));
    if (!row) throw new NotFoundException('Count not found');
    const lines = await this.db
      .select({
        line: stockCountLines,
        sku: variants.sku,
        size: variants.size,
        colour: variants.colour,
        productTitle: products.title,
        bin: stockLevels.binLocation,
      })
      .from(stockCountLines)
      .innerJoin(variants, eq(variants.id, stockCountLines.variantId))
      .innerJoin(products, eq(products.id, variants.productId))
      .leftJoin(
        stockLevels,
        and(eq(stockLevels.variantId, variants.id), eq(stockLevels.warehouseId, row.warehouseId)),
      )
      .where(eq(stockCountLines.countId, id))
      .orderBy(products.title, variants.position, variants.sku);
    const views: StockCountLineView[] = lines.map((l) => ({
      variantId: l.line.variantId,
      sku: l.sku,
      productTitle: l.productTitle,
      size: l.size,
      colour: l.colour,
      binLocation: l.bin,
      expected: l.line.expected,
      counted: l.line.counted,
      countedBy: l.line.countedBy,
      difference: l.line.counted === null ? null : l.line.counted - l.line.expected,
    }));
    return {
      ...summary(
        row,
        lines.map((l) => l.line),
      ),
      lines: views,
    };
  }

  /** Records what was found for some lines of an open count. */
  async enter(
    id: string,
    entries: { variantId: string; counted: number }[],
    actor: Actor,
  ): Promise<StockCountView> {
    await this.db.transaction(async (tx) => {
      const row = await this.lockRow(tx, id);
      if (row.status !== 'open') throw new ConflictException('This count is no longer open');
      const known = new Set(
        (
          await tx
            .select({ variantId: stockCountLines.variantId })
            .from(stockCountLines)
            .where(eq(stockCountLines.countId, id))
        ).map((l) => l.variantId),
      );
      for (const entry of entries) {
        if (!known.has(entry.variantId)) {
          throw new BadRequestException('That SKU is not part of this count');
        }
        await tx
          .update(stockCountLines)
          .set({ counted: entry.counted, countedBy: actor.id })
          .where(
            and(eq(stockCountLines.countId, id), eq(stockCountLines.variantId, entry.variantId)),
          );
      }
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'stock.count.enter',
          entity: 'stock_count',
          entityId: id,
          after: { lines: entries.length },
          ip: actor.ip,
        },
        tx,
      );
    });
    return this.get(id);
  }

  /** Freezes the counted quantities so the differences can be reviewed. */
  async submit(id: string, uncountedAsExpected: boolean, actor: Actor): Promise<StockCountView> {
    await this.db.transaction(async (tx) => {
      const row = await this.lockRow(tx, id);
      if (row.status !== 'open') throw new ConflictException('This count is no longer open');
      const lines = await tx.select().from(stockCountLines).where(eq(stockCountLines.countId, id));
      const counted = lines.filter((l) => l.counted !== null).length;
      if (counted === 0) throw new BadRequestException('Count at least one SKU before submitting');
      if (counted < lines.length) {
        if (!uncountedAsExpected) {
          throw new BadRequestException(
            `${lines.length - counted} SKUs are not counted yet; count them or submit with uncountedAsExpected`,
          );
        }
        for (const l of lines) {
          if (l.counted === null) {
            await tx
              .update(stockCountLines)
              .set({ counted: l.expected, countedBy: actor.id })
              .where(
                and(eq(stockCountLines.countId, id), eq(stockCountLines.variantId, l.variantId)),
              );
          }
        }
      }
      await tx
        .update(stockCounts)
        .set({ status: 'submitted', submittedBy: actor.id, submittedAt: new Date() })
        .where(eq(stockCounts.id, id));
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'stock.count.submit',
          entity: 'stock_count',
          entityId: id,
          after: { counted, lines: lines.length },
          ip: actor.ip,
        },
        tx,
      );
    });
    return this.get(id);
  }

  /** A different admin signs off: each difference against the current on hand becomes a count movement. */
  async approve(id: string, actor: Actor): Promise<StockCountView> {
    const touched = new Set<string>();
    await this.db.transaction(async (tx) => {
      const row = await this.lockRow(tx, id);
      if (row.status !== 'submitted')
        throw new ConflictException('Only a submitted count can be approved');
      const lines = await tx
        .select({
          line: stockCountLines,
          productId: variants.productId,
          onHand: stockLevels.onHand,
        })
        .from(stockCountLines)
        .innerJoin(variants, eq(variants.id, stockCountLines.variantId))
        .leftJoin(
          stockLevels,
          and(eq(stockLevels.variantId, variants.id), eq(stockLevels.warehouseId, row.warehouseId)),
        )
        .where(eq(stockCountLines.countId, id));
      // Separation of duties: nobody who opened, counted or submitted may approve.
      if (
        row.createdBy === actor.id ||
        row.submittedBy === actor.id ||
        lines.some((l) => l.line.countedBy === actor.id)
      ) {
        throw new ConflictException(
          'Someone who did not open, count or submit this count must approve it',
        );
      }
      let posted = 0;
      for (const { line, productId, onHand } of lines) {
        const delta = (line.counted ?? line.expected) - (onHand ?? 0);
        if (delta === 0) continue;
        try {
          await this.inventory.count(tx, {
            warehouseId: row.warehouseId,
            variantId: line.variantId,
            delta,
            countId: id,
            actorId: line.countedBy ?? row.createdBy,
            approvedBy: actor.id,
          });
        } catch (err) {
          if (err instanceof SoldOutError) {
            throw new ConflictException(
              'A counted quantity is below what open orders have reserved',
            );
          }
          throw err;
        }
        touched.add(productId);
        posted++;
      }
      await tx
        .update(stockCounts)
        .set({ status: 'approved', approvedBy: actor.id, approvedAt: new Date() })
        .where(eq(stockCounts.id, id));
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'stock.count.approve',
          entity: 'stock_count',
          entityId: id,
          after: { movements: posted },
          ip: actor.ip,
        },
        tx,
      );
    });
    await Promise.all([...touched].map((productId) => this.events.productChanged(productId)));
    return this.get(id);
  }

  async cancel(id: string, actor: Actor): Promise<StockCountView> {
    await this.db.transaction(async (tx) => {
      const row = await this.lockRow(tx, id);
      if (row.status === 'approved' || row.status === 'cancelled') {
        throw new ConflictException('This count is already closed');
      }
      await tx.update(stockCounts).set({ status: 'cancelled' }).where(eq(stockCounts.id, id));
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'stock.count.cancel',
          entity: 'stock_count',
          entityId: id,
          before: { status: row.status },
          ip: actor.ip,
        },
        tx,
      );
    });
    return this.get(id);
  }

  private async lockRow(tx: Tx, id: string): Promise<StockCountRow> {
    const [row] = await tx.select().from(stockCounts).where(eq(stockCounts.id, id)).for('update');
    if (!row) throw new NotFoundException('Count not found');
    return row;
  }
}

function summary(
  row: StockCountRow,
  lines: { expected: number; counted: number | null }[],
): StockCountSummaryView {
  return {
    id: row.id,
    scope: row.scope,
    status: row.status,
    createdBy: row.createdBy,
    submittedBy: row.submittedBy,
    approvedBy: row.approvedBy,
    createdAt: row.createdAt.toISOString(),
    submittedAt: row.submittedAt?.toISOString() ?? null,
    approvedAt: row.approvedAt?.toISOString() ?? null,
    lineCount: lines.length,
    countedLines: lines.filter((l) => l.counted !== null).length,
    differences: lines.filter((l) => l.counted !== null && l.counted !== l.expected).length,
  };
}
