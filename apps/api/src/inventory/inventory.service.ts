import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { MarketCode } from '@kapda/catalog';
import { and, eq, inArray, sql } from 'drizzle-orm';

import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { stockLevels, stockMovements, stockReservations, warehouses } from '../db/schema';
import type { StockLevelRow, WarehouseRow } from '../db/schema';
import type { Tx } from '../orders/orders.service';

/** Thrown when `on_hand - reserved` cannot cover a reservation. Checkout turns it into "just sold out". */
export class SoldOutError extends Error {
  constructor(readonly variantIds: string[]) {
    super('Just sold out');
    this.name = 'SoldOutError';
  }
}

export interface ReserveInput {
  orderId: string;
  warehouseId: string;
  lines: { variantId: string; qty: number }[];
  actorId: string | null;
  /** When the hold lapses (pending payment); null while the order is placed. */
  expiresAt: Date | null;
}

interface HeldLine {
  variantId: string;
  warehouseId: string;
  qty: number;
}

/**
 * The only writer of stock_levels (STK-1 to STK-4). Every method runs in the caller's
 * transaction, locks the rows it touches and appends a stock_movements row for each change.
 */
@Injectable()
export class InventoryService {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  async warehouseFor(market: MarketCode): Promise<WarehouseRow> {
    const [row] = await this.db
      .select()
      .from(warehouses)
      .where(eq(warehouses.market, market))
      .orderBy(warehouses.createdAt)
      .limit(1);
    if (!row) throw new NotFoundException(`No warehouse for market ${market}`);
    return row;
  }

  /** Units that can still be sold: on hand minus reserved, 0 for unknown variants. */
  async available(
    variantIds: readonly string[],
    warehouseId: string,
  ): Promise<Map<string, number>> {
    const out = new Map(variantIds.map((id) => [id, 0]));
    if (variantIds.length === 0) return out;
    const rows = await this.db
      .select()
      .from(stockLevels)
      .where(
        and(
          inArray(stockLevels.variantId, [...variantIds]),
          eq(stockLevels.warehouseId, warehouseId),
        ),
      );
    for (const r of rows) out.set(r.variantId, r.onHand - r.reserved);
    return out;
  }

  /**
   * Holds units for an order. Rows are locked in a fixed order (by variant id) so concurrent
   * reservations serialise instead of deadlocking; the second shopper for the last unit sees
   * the first one's reservation and fails cleanly (STK-4).
   */
  async reserve(tx: Tx, input: ReserveInput): Promise<void> {
    const wanted = new Map<string, number>();
    for (const line of input.lines) {
      if (line.qty <= 0) continue;
      wanted.set(line.variantId, (wanted.get(line.variantId) ?? 0) + line.qty);
    }
    if (wanted.size === 0) return;
    const ids = [...wanted.keys()].sort();
    const locked = await this.lock(tx, ids, input.warehouseId);
    const short = ids.filter((id) => {
      const level = locked.get(id);
      return !level || level.onHand - level.reserved < wanted.get(id)!;
    });
    if (short.length > 0) throw new SoldOutError(short);

    for (const id of ids) {
      const qty = wanted.get(id)!;
      await this.bump(tx, id, input.warehouseId, { reserved: qty });
      await tx.insert(stockReservations).values({
        orderId: input.orderId,
        variantId: id,
        warehouseId: input.warehouseId,
        qty,
        status: 'held',
        expiresAt: input.expiresAt,
      });
      await tx.insert(stockMovements).values({
        variantId: id,
        warehouseId: input.warehouseId,
        type: 'reserve',
        qty,
        refType: 'order',
        refId: input.orderId,
        actorId: input.actorId,
      });
    }
  }

  /** Payment arrived: the order's holds no longer expire. They are consumed when it ships. */
  async confirmHold(tx: Tx, orderId: string): Promise<void> {
    await tx
      .update(stockReservations)
      .set({ expiresAt: null, updatedAt: new Date() })
      .where(and(eq(stockReservations.orderId, orderId), eq(stockReservations.status, 'held')));
  }

  /** Lets go of every held reservation of an order (payment failed, timed out, or cancelled). */
  async release(
    tx: Tx,
    input: { orderId: string; actorId: string | null; reason: string },
  ): Promise<number> {
    return this.settle(tx, input.orderId, 'released', async (held) => {
      await this.bump(tx, held.variantId, held.warehouseId, { reserved: -held.qty });
      await tx.insert(stockMovements).values({
        variantId: held.variantId,
        warehouseId: held.warehouseId,
        type: 'release',
        qty: held.qty,
        reason: input.reason,
        refType: 'order',
        refId: input.orderId,
        actorId: input.actorId,
      });
    });
  }

  /** Turns an order's reservations into sales when it ships (STK-3). */
  async consume(tx: Tx, input: { orderId: string; actorId: string | null }): Promise<number> {
    return this.settle(tx, input.orderId, 'consumed', async (held) => {
      await this.bump(tx, held.variantId, held.warehouseId, {
        onHand: -held.qty,
        reserved: -held.qty,
      });
      await tx.insert(stockMovements).values({
        variantId: held.variantId,
        warehouseId: held.warehouseId,
        type: 'sale',
        qty: -held.qty,
        refType: 'order',
        refId: input.orderId,
        actorId: input.actorId,
      });
    });
  }

  /** Goods received: on hand goes up and the weighted average cost is updated (STK-5, STK-11). */
  async receive(
    tx: Tx,
    input: {
      warehouseId: string;
      variantId: string;
      qty: number;
      unitCost: number | null;
      actorId: string | null;
      refType?: string;
      refId?: string;
    },
  ): Promise<void> {
    if (!Number.isInteger(input.qty) || input.qty <= 0) {
      throw new RangeError('qty must be a positive integer');
    }
    const level = await this.ensureLevel(tx, input.variantId, input.warehouseId);
    const avgCost =
      input.unitCost === null
        ? level.avgCost
        : Math.round(
            (level.avgCost * level.onHand + input.unitCost * input.qty) /
              (level.onHand + input.qty),
          );
    await this.bump(tx, input.variantId, input.warehouseId, { onHand: input.qty, avgCost });
    await tx.insert(stockMovements).values({
      variantId: input.variantId,
      warehouseId: input.warehouseId,
      type: 'receipt',
      qty: input.qty,
      unitCost: input.unitCost,
      refType: input.refType ?? null,
      refId: input.refId ?? null,
      actorId: input.actorId,
    });
  }

  /** Manual correction with a reason (STK-7). The second approver for large values lands in T5.3b. */
  async adjust(
    tx: Tx,
    input: {
      warehouseId: string;
      variantId: string;
      delta: number;
      reason: string;
      actorId: string | null;
    },
  ): Promise<void> {
    if (!Number.isInteger(input.delta) || input.delta === 0) {
      throw new RangeError('delta must be a non-zero integer');
    }
    if (!input.reason.trim()) throw new RangeError('reason is required');
    const level = await this.ensureLevel(tx, input.variantId, input.warehouseId);
    if (level.onHand + input.delta < level.reserved) throw new SoldOutError([input.variantId]);
    await this.bump(tx, input.variantId, input.warehouseId, { onHand: input.delta });
    await tx.insert(stockMovements).values({
      variantId: input.variantId,
      warehouseId: input.warehouseId,
      type: 'adjustment',
      qty: input.delta,
      reason: input.reason,
      actorId: input.actorId,
    });
  }

  /** Applies signed changes to one locked stock row and advances its version. */
  private async bump(
    tx: Tx,
    variantId: string,
    warehouseId: string,
    change: { onHand?: number; reserved?: number; avgCost?: number },
  ): Promise<void> {
    await tx
      .update(stockLevels)
      .set({
        ...(change.onHand ? { onHand: sql`${stockLevels.onHand} + ${change.onHand}` } : {}),
        ...(change.reserved ? { reserved: sql`${stockLevels.reserved} + ${change.reserved}` } : {}),
        ...(change.avgCost !== undefined ? { avgCost: change.avgCost } : {}),
        version: sql`${stockLevels.version} + 1`,
        updatedAt: new Date(),
      })
      .where(and(eq(stockLevels.variantId, variantId), eq(stockLevels.warehouseId, warehouseId)));
  }

  private async settle(
    tx: Tx,
    orderId: string,
    to: 'released' | 'consumed',
    apply: (held: HeldLine) => Promise<void>,
  ): Promise<number> {
    const held = await tx
      .select()
      .from(stockReservations)
      .where(and(eq(stockReservations.orderId, orderId), eq(stockReservations.status, 'held')))
      .for('update');
    if (held.length === 0) return 0;
    const ids = [...new Set(held.map((h) => h.variantId))].sort();
    await this.lock(tx, ids, held[0]!.warehouseId);
    for (const h of held) {
      await apply(h);
      await tx
        .update(stockReservations)
        .set({ status: to, updatedAt: new Date() })
        .where(eq(stockReservations.id, h.id));
    }
    return held.length;
  }

  private async lock(
    tx: Tx,
    variantIds: string[],
    warehouseId: string,
  ): Promise<Map<string, StockLevelRow>> {
    if (variantIds.length === 0) return new Map();
    const rows = await tx
      .select()
      .from(stockLevels)
      .where(
        and(inArray(stockLevels.variantId, variantIds), eq(stockLevels.warehouseId, warehouseId)),
      )
      .orderBy(stockLevels.variantId)
      .for('update');
    return new Map(rows.map((r) => [r.variantId, r]));
  }

  private async ensureLevel(
    tx: Tx,
    variantId: string,
    warehouseId: string,
  ): Promise<StockLevelRow> {
    await tx.insert(stockLevels).values({ variantId, warehouseId }).onConflictDoNothing();
    const locked = await this.lock(tx, [variantId], warehouseId);
    return locked.get(variantId)!;
  }
}
