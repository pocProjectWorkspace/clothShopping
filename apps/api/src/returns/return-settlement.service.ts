import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, ne, sql } from 'drizzle-orm';

import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { payments, refunds, returns, variants } from '../db/schema';
import type { OrderRow, ReturnCondition, ReturnItemRow, ReturnRow } from '../db/schema';
import { InventoryService, SoldOutError } from '../inventory/inventory.service';
import { InvoicesService } from '../invoices/invoices.service';
import { OrdersService } from '../orders/orders.service';
import type { OrderWithItems, Tx } from '../orders/orders.service';
import { creditFor } from './credit';

export const EXCHANGE_COUPON_CODE = 'EXCHANGE';

export type SettlementOutcome =
  | { kind: 'rejected' }
  | { kind: 'refund'; refundId: string; creditNoteId: string }
  | { kind: 'exchange'; exchangeOrderId: string; creditNoteId: string }
  | { kind: 'exchange_sold_out'; refundId: string; creditNoteId: string };

/**
 * What happens once the warehouse has looked at a returned parcel (T4.3c). Good units earn a
 * credit note; a return then owes a refund, an exchange turns into a zero-total replacement
 * order that goes through the normal warehouse flow. Damaged units earn nothing.
 */
@Injectable()
export class ReturnSettlementService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    private readonly orders: OrdersService,
    private readonly inventory: InventoryService,
    private readonly invoices: InvoicesService,
  ) {}

  async settle(
    tx: Tx,
    input: {
      ret: ReturnRow;
      items: (ReturnItemRow & { condition: ReturnCondition })[];
      order: OrderWithItems;
      actorId: string;
    },
  ): Promise<SettlementOutcome> {
    const { ret, order } = input;
    const good = input.items.filter((i) => i.condition === 'good');
    const now = new Date();
    if (good.length === 0) {
      await tx
        .update(returns)
        .set({
          status: 'rejected',
          decisionNote: 'Received damaged; nothing to refund',
          resolvedAt: now,
          updatedAt: now,
        })
        .where(eq(returns.id, ret.id));
      await this.closeIfSettled(tx, order.id, input.actorId);
      return { kind: 'rejected' };
    }

    const credit = creditFor(order, good);
    const note = await this.invoices.issueCreditNote(tx, {
      order,
      returnId: ret.id,
      lines: credit.lines.map((l) => ({
        title: l.title,
        size: l.size,
        colour: l.colour,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        taxRateBp: l.taxRateBp,
        taxAmount: l.taxAmount,
      })),
      totals: {
        subtotal: credit.subtotal,
        couponDiscount: credit.couponDiscount,
        deliveryFee: 0,
        taxTotal: credit.taxTotal,
        total: credit.total,
      },
    });

    if (ret.kind === 'exchange') {
      const exchangeOrderId = await this.placeReplacement(tx, order, ret, good, input.actorId);
      if (exchangeOrderId) {
        await tx
          .update(returns)
          .set({ status: 'refunded', exchangeOrderId, resolvedAt: now, updatedAt: now })
          .where(eq(returns.id, ret.id));
        await this.closeIfSettled(tx, order.id, input.actorId);
        return { kind: 'exchange', exchangeOrderId, creditNoteId: note.id };
      }
    }

    const refundId = await this.owe(tx, order, ret, credit.total, now);
    return ret.kind === 'exchange'
      ? { kind: 'exchange_sold_out', refundId, creditNoteId: note.id }
      : { kind: 'refund', refundId, creditNoteId: note.id };
  }

  /** The refund row T4.4 will send: to the original payment when there was one, else by bank. */
  private async owe(
    tx: Tx,
    order: OrderRow,
    ret: ReturnRow,
    amount: number,
    now: Date,
  ): Promise<string> {
    const [captured] = await tx
      .select()
      .from(payments)
      .where(
        and(
          eq(payments.orderId, order.id),
          eq(payments.status, 'captured'),
          ne(payments.provider, 'cod'),
        ),
      )
      .limit(1);
    const [row] = await tx
      .insert(refunds)
      .values({
        orderId: order.id,
        returnId: ret.id,
        paymentId: captured?.id ?? null,
        amount,
        currency: order.currency.trim(),
        method: captured ? 'original' : 'bank',
        status: 'pending',
        reason: `${ret.kind} ${ret.id}`,
      })
      .returning({ id: refunds.id });
    await tx.update(returns).set({ updatedAt: now }).where(eq(returns.id, ret.id));
    return row!.id;
  }

  /**
   * A replacement order for the good units: same shopper, address and payment method, priced
   * at the original unit prices and discounted in full under the EXCHANGE code, so the invoice
   * nets to zero against the credit note. Stock is reserved now; null when a size has run out.
   */
  private async placeReplacement(
    tx: Tx,
    order: OrderWithItems,
    ret: ReturnRow,
    good: ReturnItemRow[],
    actorId: string,
  ): Promise<string | null> {
    const wanted = good.filter((g) => g.replacementVariantId);
    if (wanted.length === 0) return null;
    const replacementIds = [...new Set(wanted.map((g) => g.replacementVariantId!))];
    const rows = await tx
      .select({ id: variants.id, size: variants.size, colour: variants.colour })
      .from(variants)
      .where(inArray(variants.id, replacementIds));
    const variantOf = new Map(rows.map((r) => [r.id, r]));
    const lines = wanted.map((g) => {
      const original = order.items.find((i) => i.id === g.orderItemId)!;
      const v = variantOf.get(g.replacementVariantId!)!;
      return { original, v, quantity: g.quantity };
    });
    const totalMrp = lines.reduce((s, l) => s + l.original.unitMrp * l.quantity, 0);
    const value = lines.reduce((s, l) => s + l.original.unitPrice * l.quantity, 0);

    const warehouseId = order.warehouseId ?? (await this.inventory.warehouseFor(order.market)).id;
    const savepoint = `exchange_${ret.id.replaceAll('-', '')}`;
    await tx.execute(sql.raw(`savepoint ${savepoint}`));
    try {
      const created = await this.orders.insert(
        tx,
        {
          userId: order.userId,
          market: order.market,
          warehouseId,
          currency: order.currency,
          addressSnapshot: order.addressSnapshot,
          status: 'placed',
          paymentMethod: order.paymentMethod,
          totalMrp,
          productDiscount: totalMrp - value,
          couponDiscount: value,
          deliveryFee: 0,
          taxTotal: 0,
          total: 0,
          couponCode: EXCHANGE_COUPON_CODE,
          placedAt: new Date(),
        },
        lines.map((l) => ({
          variantId: l.v.id,
          titleSnapshot: l.original.titleSnapshot,
          size: l.v.size,
          colour: l.v.colour,
          quantity: l.quantity,
          unitPrice: l.original.unitPrice,
          unitMrp: l.original.unitMrp,
          taxRateBp: l.original.taxRateBp,
          taxAmount: 0,
        })),
        actorId,
      );
      await this.inventory.reserve(tx, {
        orderId: created.id,
        warehouseId,
        lines: lines.map((l) => ({ variantId: l.v.id, qty: l.quantity })),
        actorId,
        expiresAt: null,
      });
      await tx.execute(sql.raw(`release savepoint ${savepoint}`));
      return created.id;
    } catch (err) {
      if (err instanceof SoldOutError) {
        await tx.execute(sql.raw(`rollback to savepoint ${savepoint}`));
        return null;
      }
      throw err;
    }
  }

  /** delivered / return_requested → closed once every return on the order is settled. */
  async closeIfSettled(tx: Tx, orderId: string, actorId: string | null): Promise<boolean> {
    const open = await tx
      .select({ id: returns.id })
      .from(returns)
      .where(
        and(
          eq(returns.orderId, orderId),
          ne(returns.status, 'rejected'),
          ne(returns.status, 'refunded'),
        ),
      );
    if (open.length > 0) return false;
    const order = await this.orders.findById(orderId, tx);
    if (order?.status !== 'return_requested') return false;
    await this.orders.transition(orderId, { to: 'closed', actorId, reason: 'returns settled' }, tx);
    return true;
  }
}
