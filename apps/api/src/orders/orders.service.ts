import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { MarketCode } from '@kapda/catalog';
import { and, asc, desc, eq, sql } from 'drizzle-orm';

import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { orderEvents, orderItems, orders } from '../db/schema';
import type {
  NewOrderItemRow,
  NewOrderRow,
  OrderEventRow,
  OrderItemRow,
  OrderRow,
  OrderStatus,
} from '../db/schema';
import { InvalidTransitionError, assertTransition } from './order-status';

/** A transaction handle or the pool; every write here runs inside the caller's transaction when given one. */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type Executor = Db | Tx;

/**
 * Runs inside the transition's transaction, after the order and its event are written. Used by
 * notifications; keep it cheap and let it throw only when the transition itself should fail.
 */
export type TransitionListener = (input: {
  tx: Tx;
  order: OrderRow;
  /** Null when the order was just created in `to`. */
  from: OrderStatus | null;
  to: OrderStatus;
}) => Promise<void>;

export interface TransitionInput {
  to: OrderStatus;
  /** The staff member or shopper who acted; null for the system (webhook, timeout job). */
  actorId: string | null;
  reason?: string;
}

export interface OrderWithItems extends OrderRow {
  items: OrderItemRow[];
}

/**
 * The order model (T3.4): a single status per order, changed only through `transition`, which
 * checks the state machine and writes `order_events` in the same transaction.
 */
@Injectable()
export class OrdersService {
  private readonly listeners: TransitionListener[] = [];

  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  /** Registers a hook for every status change. Modules call this once at bootstrap. */
  onTransition(listener: TransitionListener): void {
    this.listeners.push(listener);
  }

  /** Inserts an order with its items and the opening event. Callers (T3.5) run this in their transaction. */
  async insert(
    tx: Executor,
    order: Omit<NewOrderRow, 'number'>,
    items: Omit<NewOrderItemRow, 'orderId'>[],
    actorId: string | null,
  ): Promise<OrderWithItems> {
    const number = await nextOrderNumber(tx, order.market);
    const [row] = await tx
      .insert(orders)
      .values({ ...order, number })
      .returning();
    const inserted = items.length
      ? await tx
          .insert(orderItems)
          .values(items.map((i) => ({ ...i, orderId: row!.id })))
          .returning()
      : [];
    await tx.insert(orderEvents).values({
      orderId: row!.id,
      fromStatus: null,
      toStatus: row!.status,
      actorId,
      reason: 'created',
    });
    for (const listener of this.listeners) {
      await listener({ tx: tx as Tx, order: row!, from: null, to: row!.status });
    }
    return { ...row!, items: inserted };
  }

  /**
   * Moves an order along the state machine. The row is locked for the duration so two
   * concurrent changes cannot both pass the guard. Throws 409 for a disallowed move.
   */
  async findWithItems(orderId: string): Promise<OrderWithItems | null> {
    const row = await this.findById(orderId);
    if (!row) return null;
    const items = await this.db.select().from(orderItems).where(eq(orderItems.orderId, row.id));
    return { ...row, items };
  }

  async findById(orderId: string, tx?: Tx): Promise<OrderRow | null> {
    const [row] = await (tx ?? this.db)
      .select()
      .from(orders)
      .where(eq(orders.id, orderId))
      .limit(1);
    return row ?? null;
  }

  async transition(orderId: string, input: TransitionInput, tx?: Tx): Promise<OrderRow> {
    const run = async (t: Tx): Promise<OrderRow> => {
      const [current] = await t.select().from(orders).where(eq(orders.id, orderId)).for('update');
      if (!current) throw new NotFoundException('Order not found');
      try {
        assertTransition(current.status, input.to);
      } catch (err) {
        if (err instanceof InvalidTransitionError) throw new ConflictException(err.message);
        throw err;
      }
      const now = new Date();
      const [updated] = await t
        .update(orders)
        .set({
          status: input.to,
          updatedAt: now,
          ...(input.to === 'placed' && !current.placedAt ? { placedAt: now } : {}),
        })
        .where(eq(orders.id, orderId))
        .returning();
      await t.insert(orderEvents).values({
        orderId,
        fromStatus: current.status,
        toStatus: input.to,
        actorId: input.actorId,
        reason: input.reason ?? null,
        at: now,
      });
      for (const listener of this.listeners) {
        await listener({ tx: t, order: updated!, from: current.status, to: input.to });
      }
      return updated!;
    };
    return tx ? run(tx) : this.db.transaction(run);
  }

  async findForUser(orderId: string, userId: string): Promise<OrderWithItems | null> {
    const [row] = await this.db
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.userId, userId)));
    if (!row) return null;
    const items = await this.db.select().from(orderItems).where(eq(orderItems.orderId, row.id));
    return { ...row, items };
  }

  async listForUser(userId: string): Promise<OrderWithItems[]> {
    const rows = await this.db
      .select()
      .from(orders)
      .where(eq(orders.userId, userId))
      .orderBy(desc(orders.createdAt));
    if (rows.length === 0) return [];
    const items = await this.db
      .select()
      .from(orderItems)
      .where(
        sql`${orderItems.orderId} in (${sql.join(
          rows.map((r) => sql`${r.id}`),
          sql`, `,
        )})`,
      );
    return rows.map((r) => ({ ...r, items: items.filter((i) => i.orderId === r.id) }));
  }

  async events(orderId: string): Promise<OrderEventRow[]> {
    return this.db
      .select()
      .from(orderEvents)
      .where(eq(orderEvents.orderId, orderId))
      .orderBy(asc(orderEvents.at));
  }
}

/** IN-0000001, AE-0000001: one Postgres sequence per market, created by migration 0009. */
export async function nextOrderNumber(tx: Executor, market: MarketCode): Promise<string> {
  const seq = `order_number_${market.toLowerCase()}`;
  const result = await tx.execute<{ n: string }>(sql`select nextval(${seq}) as n`);
  const rows = (Array.isArray(result) ? result : result.rows) as { n: string | number }[];
  return `${market}-${String(rows[0]!.n).padStart(7, '0')}`;
}
