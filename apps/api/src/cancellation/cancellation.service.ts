import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, ne } from 'drizzle-orm';

import { AuditService } from '../audit/audit.service';
import { COURIER_PROVIDERS } from '../courier/courier.provider';
import type { CourierProviders } from '../courier/courier.provider';
import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { payments, shipmentEvents, shipments } from '../db/schema';
import type { OrderRow } from '../db/schema';
import { InventoryService } from '../inventory/inventory.service';
import { OrdersService } from '../orders/orders.service';
import { RefundsService } from '../refunds/refunds.service';
import type { Tx } from '../orders/orders.service';
import { canCancel } from './can-cancel';

export interface CancelInput {
  /** Who asked: the shopper or a staff member. */
  actorId: string;
  reason?: string | undefined;
}

/**
 * Cancels an order before dispatch (ORD-2, ADM-2). In one transaction: the order moves to
 * cancelled, its stock reservations are released, a courier booking is withdrawn and the
 * shipment closed, and a prepaid order gets a pending refund of what was captured. Refunds
 * reach the gateway in T4.4.
 */
@Injectable()
export class CancellationService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    @Inject(COURIER_PROVIDERS) private readonly couriers: CourierProviders,
    private readonly orders: OrdersService,
    private readonly inventory: InventoryService,
    private readonly audit: AuditService,
    private readonly refunds: RefundsService,
  ) {}

  /** The shopper cancels their own order. 404 when it is not theirs. */
  async cancelForUser(userId: string, orderId: string, input: CancelInput): Promise<OrderRow> {
    if (!/^[0-9a-f-]{36}$/.test(orderId)) throw new NotFoundException('Order not found');
    const order = await this.orders.findForUser(orderId, userId);
    if (!order) throw new NotFoundException('Order not found');
    return this.cancel(order, input);
  }

  /** Support cancels on the shopper's behalf; the reason is required and the action is audited. */
  async cancelAsStaff(
    orderId: string,
    input: CancelInput & { reason: string; ip?: string | undefined },
  ): Promise<OrderRow> {
    if (!/^[0-9a-f-]{36}$/.test(orderId)) throw new NotFoundException('Order not found');
    const order = await this.orders.findById(orderId);
    if (!order) throw new NotFoundException('Order not found');
    const result = await this.cancel(order, input, async (tx) => {
      await this.audit.record(
        {
          actorId: input.actorId,
          action: 'order.cancel',
          entity: 'order',
          entityId: order.id,
          before: { status: order.status },
          after: { status: 'cancelled', reason: input.reason },
          ip: input.ip,
        },
        tx,
      );
    });
    return result;
  }

  private async cancel(
    order: OrderRow,
    input: CancelInput,
    also?: (tx: Tx) => Promise<void>,
  ): Promise<OrderRow> {
    if (!canCancel(order.status)) {
      throw new ConflictException(`An order in ${order.status} can no longer be cancelled`);
    }
    const reason = input.reason?.trim() || 'cancelled before dispatch';
    const parcel = await this.openForwardShipment(order.id);
    // Ask the courier first: if they refuse, nothing here changes and the caller sees the error.
    if (parcel) await this.couriers.for(order.market).cancel(parcel.awb);

    const { updated, refund } = await this.db.transaction(async (tx) => {
      const fresh = await this.orders.findById(order.id, tx);
      if (!fresh || !canCancel(fresh.status)) {
        throw new ConflictException('This order can no longer be cancelled');
      }
      const updated = await this.orders.transition(
        order.id,
        { to: 'cancelled', actorId: input.actorId, reason },
        tx,
      );
      await this.inventory.release(tx, { orderId: order.id, actorId: input.actorId, reason });
      if (parcel) {
        await tx
          .update(shipments)
          .set({ status: 'cancelled', updatedAt: new Date() })
          .where(eq(shipments.id, parcel.id));
        await tx
          .insert(shipmentEvents)
          .values({ shipmentId: parcel.id, status: 'cancelled', raw: { reason } });
      }
      const refund = await this.refundCaptured(tx, order, reason);
      await also?.(tx);
      return { updated, refund };
    });
    if (refund) await this.refunds.kick(refund);
    return updated;
  }

  private async openForwardShipment(orderId: string) {
    const [row] = await this.db
      .select()
      .from(shipments)
      .where(and(eq(shipments.orderId, orderId), eq(shipments.kind, 'forward')))
      .limit(1);
    return row && row.status === 'booked' ? row : null;
  }

  /** A captured gateway payment is owed back in full; a cash order has nothing to return. */
  private async refundCaptured(tx: Tx, order: OrderRow, reason: string) {
    const [captured] = await tx
      .select({ id: payments.id })
      .from(payments)
      .where(
        and(
          eq(payments.orderId, order.id),
          eq(payments.status, 'captured'),
          ne(payments.provider, 'cod'),
        ),
      )
      .limit(1);
    if (!captured) return null;
    return this.refunds.owe(tx, { order, amount: order.total, reason: `cancelled: ${reason}` });
  }
}
