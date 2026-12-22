import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { AdminReturnView } from '@kapda/catalog';
import { and, asc, eq, inArray } from 'drizzle-orm';

import { AuditService } from '../audit/audit.service';
import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { orders, returnItems, returns, shipments } from '../db/schema';
import type { ReturnCondition, ReturnRow, ReturnStatus, ShipmentRow } from '../db/schema';
import { DOCUMENT_STORAGE } from '../documents/document-storage';
import type { DocumentStorage, StoredDocument } from '../documents/document-storage';
import { FulfilmentService } from '../fulfilment/fulfilment.service';
import { InventoryService } from '../inventory/inventory.service';
import type { MarketRecord } from '../market/market.types';
import { InvoicesService } from '../invoices/invoices.service';
import { OrdersService } from '../orders/orders.service';
import { RefundsService } from '../refunds/refunds.service';
import { ReturnSettlementService } from './return-settlement.service';
import type { ReturnWithItems } from './return-rules';
import { toReturnView } from './return-view';

export interface StaffActor {
  id: string;
  ip?: string | undefined;
}

export interface ReceiveLine {
  orderItemId: string;
  condition: ReturnCondition;
  note?: string | undefined;
}

/** Staff side of returns: approve or reject, then receive the parcel at the warehouse (FUL, ADM-2). */
@Injectable()
export class AdminReturnsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    @Inject(DOCUMENT_STORAGE) private readonly storage: DocumentStorage,
    private readonly orders: OrdersService,
    private readonly fulfilment: FulfilmentService,
    private readonly inventory: InventoryService,
    private readonly audit: AuditService,
    private readonly settlement: ReturnSettlementService,
    private readonly invoices: InvoicesService,
    private readonly refunds: RefundsService,
  ) {}

  async list(market: MarketRecord, status?: ReturnStatus): Promise<AdminReturnView[]> {
    const rows = await this.db
      .select({
        ret: returns,
        order: { id: orders.id, number: orders.number, market: orders.market },
      })
      .from(returns)
      .innerJoin(orders, eq(orders.id, returns.orderId))
      .where(
        status
          ? and(eq(orders.market, market.code), eq(returns.status, status))
          : eq(orders.market, market.code),
      )
      .orderBy(asc(returns.requestedAt));
    const full = await this.withItems(rows.map((r) => r.ret));
    const pickups = await this.pickups(full);
    return rows.map((r, i) => ({
      ...toReturnView(full[i]!, pickupOf(full[i]!, pickups)),
      orderId: r.order.id,
      orderNumber: r.order.number,
      market: r.order.market,
    }));
  }

  async get(market: MarketRecord, returnId: string): Promise<AdminReturnView> {
    const { ret, order } = await this.load(market, returnId);
    const [full] = await this.withItems([ret]);
    const pickups = await this.pickups([full!]);
    return {
      ...toReturnView(full!, pickupOf(full!, pickups)),
      orderId: order.id,
      orderNumber: order.number,
      market: order.market,
    };
  }

  /** Streams the shopper's n-th photo (1-based) to staff. */
  async photo(market: MarketRecord, returnId: string, index: number): Promise<StoredDocument> {
    const { ret } = await this.load(market, returnId);
    const key = ret.photos[index - 1];
    if (!key) throw new NotFoundException('No such photo');
    const stored = await this.storage.get(key);
    if (!stored) throw new NotFoundException('Photo file not found');
    return stored;
  }

  /** Support agrees: the reverse pickup is booked and the shopper's parcel is on its way back. */
  async approve(
    market: MarketRecord,
    returnId: string,
    actor: StaffActor,
  ): Promise<AdminReturnView> {
    const { ret } = await this.load(market, returnId);
    if (ret.status !== 'requested') {
      throw new ConflictException(`A return in ${ret.status} cannot be approved`);
    }
    const order = await this.orders.findWithItems(ret.orderId);
    if (!order) throw new NotFoundException('Order not found');
    await this.db.transaction(async (tx) => {
      const pickup = await this.fulfilment.bookReturnPickup(tx, order, ret.id);
      await tx
        .update(returns)
        .set({ status: 'approved', pickupShipmentId: pickup.id, updatedAt: new Date() })
        .where(eq(returns.id, ret.id));
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'return.approve',
          entity: 'return',
          entityId: ret.id,
          before: { status: ret.status },
          after: { status: 'approved', pickupShipmentId: pickup.id, awb: pickup.awb },
          ip: actor.ip,
        },
        tx,
      );
    });
    return this.get(market, returnId);
  }

  /** Support declines with a note. The order closes if nothing else is open on it. */
  async reject(
    market: MarketRecord,
    returnId: string,
    note: string,
    actor: StaffActor,
  ): Promise<AdminReturnView> {
    const { ret } = await this.load(market, returnId);
    if (ret.status !== 'requested') {
      throw new ConflictException(`A return in ${ret.status} cannot be rejected`);
    }
    await this.db.transaction(async (tx) => {
      await tx
        .update(returns)
        .set({
          status: 'rejected',
          decisionNote: note,
          resolvedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(returns.id, ret.id));
      await this.settlement.closeIfSettled(tx, ret.orderId, actor.id);
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'return.reject',
          entity: 'return',
          entityId: ret.id,
          before: { status: ret.status },
          after: { status: 'rejected', note },
          ip: actor.ip,
        },
        tx,
      );
    });
    return this.get(market, returnId);
  }

  /**
   * The warehouse opens the parcel. Good units go back on the shelf through the inventory
   * service; damaged units are received and written off in the same ledger, so the movements
   * tell the whole story (STK-2). Then the return settles: a credit note and a refund, or a
   * replacement order for an exchange; nothing for a parcel that came back damaged.
   */
  async receive(
    market: MarketRecord,
    returnId: string,
    lines: ReceiveLine[],
    actor: StaffActor,
  ): Promise<AdminReturnView> {
    const { ret, order } = await this.load(market, returnId);
    if (ret.status !== 'approved' && ret.status !== 'picked_up') {
      throw new ConflictException(`A return in ${ret.status} cannot be received`);
    }
    const [full] = await this.withItems([ret]);
    const items = full!.items;
    const byItem = new Map(lines.map((l) => [l.orderItemId, l]));
    if (byItem.size !== lines.length || items.some((i) => !byItem.has(i.orderItemId))) {
      throw new ConflictException('State the condition of every item in the return, once');
    }
    const fullOrder = (await this.orders.findWithItems(order.id))!;
    const orderItems = fullOrder.items;
    const warehouse = await this.inventory.warehouseFor(order.market);

    const outcome = await this.db.transaction(async (tx) => {
      for (const item of items) {
        const line = byItem.get(item.orderItemId)!;
        const variantId = orderItems.find((o) => o.id === item.orderItemId)!.variantId;
        await this.inventory.receive(tx, {
          warehouseId: warehouse.id,
          variantId,
          qty: item.quantity,
          unitCost: null,
          actorId: actor.id,
          refType: 'return',
          refId: ret.id,
        });
        if (line.condition === 'damaged') {
          await this.inventory.adjust(tx, {
            warehouseId: warehouse.id,
            variantId,
            delta: -item.quantity,
            reason: `damaged return${line.note ? `: ${line.note}` : ''}`,
            actorId: actor.id,
          });
        }
        await tx
          .update(returnItems)
          .set({ condition: line.condition })
          .where(
            and(eq(returnItems.returnId, ret.id), eq(returnItems.orderItemId, item.orderItemId)),
          );
      }
      await tx
        .update(returns)
        .set({ status: 'received', updatedAt: new Date() })
        .where(eq(returns.id, ret.id));
      const settled = await this.settlement.settle(tx, {
        ret,
        items: items.map((i) => ({ ...i, condition: byItem.get(i.orderItemId)!.condition })),
        order: fullOrder,
        actorId: actor.id,
      });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'return.receive',
          entity: 'return',
          entityId: ret.id,
          before: { status: ret.status },
          after: {
            status: 'received',
            items: lines.map((l) => ({ orderItemId: l.orderItemId, condition: l.condition })),
            settlement: settled,
          },
          ip: actor.ip,
        },
        tx,
      );
      return settled;
    });
    if (outcome.kind === 'exchange') this.invoices.issueLater(outcome.exchangeOrderId);
    if (outcome.kind === 'refund' || outcome.kind === 'exchange_sold_out') {
      await this.refunds.kick({ id: outcome.refundId, method: 'original' });
    }
    return this.get(market, returnId);
  }

  private async load(market: MarketRecord, returnId: string) {
    if (!/^[0-9a-f-]{36}$/.test(returnId)) throw new NotFoundException('Return not found');
    const [row] = await this.db
      .select({ ret: returns, order: orders })
      .from(returns)
      .innerJoin(orders, eq(orders.id, returns.orderId))
      .where(and(eq(returns.id, returnId), eq(orders.market, market.code)))
      .limit(1);
    if (!row) throw new NotFoundException('Return not found');
    return row;
  }

  private async withItems(rows: ReturnRow[]): Promise<ReturnWithItems[]> {
    if (rows.length === 0) return [];
    const items = await this.db
      .select()
      .from(returnItems)
      .where(
        inArray(
          returnItems.returnId,
          rows.map((r) => r.id),
        ),
      );
    return rows.map((r) => ({ ...r, items: items.filter((i) => i.returnId === r.id) }));
  }

  private async pickups(rows: ReturnWithItems[]): Promise<Map<string, ShipmentRow>> {
    const ids = rows.map((r) => r.pickupShipmentId).filter((id): id is string => id !== null);
    const out = new Map<string, ShipmentRow>();
    if (ids.length === 0) return out;
    for (const row of await this.db.select().from(shipments).where(inArray(shipments.id, ids))) {
      out.set(row.id, row);
    }
    return out;
  }
}

function pickupOf(row: ReturnWithItems, pickups: Map<string, ShipmentRow>): ShipmentRow | null {
  return row.pickupShipmentId ? (pickups.get(row.pickupShipmentId) ?? null) : null;
}
