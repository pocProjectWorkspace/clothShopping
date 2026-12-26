import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type {
  AdminOrderCustomerView,
  AdminOrderSummaryView,
  AdminOrderView,
  PageView,
  RefundView,
} from '@kapda/catalog';
import { and, desc, eq, ilike, inArray, ne, or, sql } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';

import { AuditService } from '../audit/audit.service';
import { normalisePhone } from '../auth/phone';
import { CheckoutService } from '../checkout/checkout.service';
import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { orderItems, orders, refunds, users } from '../db/schema';
import type { OrderStatus, UserRow } from '../db/schema';
import type { MarketRecord } from '../market/market.types';
import { OrdersService } from '../orders/orders.service';
import type { OrderWithItems } from '../orders/orders.service';
import { toRefundView } from '../refunds/refund-view';
import { RefundsService } from '../refunds/refunds.service';

export interface OrderSearch {
  q?: string | undefined;
  status?: OrderStatus | undefined;
  page: number;
  pageSize: number;
}

export interface StaffActor {
  id: string;
  ip?: string | undefined;
}

/**
 * The support console's view of orders (ADM-2): search by number or phone, one order with its
 * timeline, and a goodwill refund. Cancelling lives in the cancellation module and returns on
 * the shopper's behalf in the returns service; both are reached from the same controller.
 */
@Injectable()
export class SupportOrdersService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    private readonly orders: OrdersService,
    private readonly checkout: CheckoutService,
    private readonly refunds: RefundsService,
    private readonly audit: AuditService,
  ) {}

  /** Newest first. A query that reads as a phone number (in any format) matches the shopper or the delivery address; anything else matches the start of the order number. */
  async search(market: MarketRecord, query: OrderSearch): Promise<PageView<AdminOrderSummaryView>> {
    const where: SQL[] = [eq(orders.market, market.code)];
    if (query.status) where.push(eq(orders.status, query.status));
    const q = query.q?.trim();
    if (q) {
      const phone = normalisePhone(q, market.dialCode);
      if (phone) {
        where.push(
          or(eq(users.phone, phone), sql`${orders.addressSnapshot}->>'phone' = ${phone}`)!,
        );
      } else {
        where.push(ilike(orders.number, `${q.replace(/[%_]/g, '')}%`));
      }
    }
    const [count] = await this.db
      .select({ total: sql<number>`count(*)`.mapWith(Number) })
      .from(orders)
      .innerJoin(users, eq(users.id, orders.userId))
      .where(and(...where));
    const rows = await this.db
      .select({ order: orders, user: users })
      .from(orders)
      .innerJoin(users, eq(users.id, orders.userId))
      .where(and(...where))
      .orderBy(desc(orders.createdAt))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);
    const counts = new Map<string, number>();
    if (rows.length > 0) {
      const sums = await this.db
        .select({
          orderId: orderItems.orderId,
          units: sql<number>`sum(${orderItems.quantity})`.mapWith(Number),
        })
        .from(orderItems)
        .where(
          inArray(
            orderItems.orderId,
            rows.map((r) => r.order.id),
          ),
        )
        .groupBy(orderItems.orderId);
      for (const s of sums) counts.set(s.orderId, s.units);
    }
    return {
      items: rows.map((r) => ({
        id: r.order.id,
        number: r.order.number,
        status: r.order.status,
        paymentMethod: r.order.paymentMethod,
        total: r.order.total,
        currency: market.currency,
        itemCount: counts.get(r.order.id) ?? 0,
        placedAt: r.order.placedAt?.toISOString() ?? null,
        createdAt: r.order.createdAt.toISOString(),
        customer: customerView(r.user, r.order.addressSnapshot.name),
      })),
      total: count?.total ?? 0,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async get(market: MarketRecord, orderId: string): Promise<AdminOrderView> {
    const order = await this.orderInMarket(market, orderId);
    const [view, events, [user]] = await Promise.all([
      this.checkout.viewForStaff(order, market),
      this.orders.events(order.id),
      this.db.select().from(users).where(eq(users.id, order.userId)).limit(1),
    ]);
    return {
      ...view,
      customer: user
        ? customerView(user, order.addressSnapshot.name)
        : { id: order.userId, phone: null, name: order.addressSnapshot.name, email: null },
      events: events.map((e) => ({
        fromStatus: e.fromStatus,
        toStatus: e.toStatus,
        actorId: e.actorId,
        reason: e.reason,
        at: e.at.toISOString(),
      })),
    };
  }

  /**
   * A goodwill refund on a placed order: to the original payment when one was captured, or to
   * the shopper's bank account otherwise. Everything refunded so far plus this may not exceed
   * the order total.
   */
  async refund(
    market: MarketRecord,
    orderId: string,
    input: { amount: number; reason: string },
    actor: StaffActor,
  ): Promise<RefundView> {
    const order = await this.orderInMarket(market, orderId);
    if (order.status === 'pending_payment' || order.status === 'cancelled') {
      throw new ConflictException({
        message: `An order in ${order.status} cannot be refunded here`,
        reason: 'not_refundable',
      });
    }
    const row = await this.db.transaction(async (tx) => {
      // Lock the order so two agents cannot each refund the remainder at once.
      await tx.select({ id: orders.id }).from(orders).where(eq(orders.id, order.id)).for('update');
      const [sofar] = await tx
        .select({ amount: sql<number>`coalesce(sum(${refunds.amount}), 0)`.mapWith(Number) })
        .from(refunds)
        .where(and(eq(refunds.orderId, order.id), ne(refunds.status, 'failed')));
      if ((sofar?.amount ?? 0) + input.amount > order.total) {
        throw new ConflictException({
          message: 'That would refund more than the order is worth',
          reason: 'amount_exceeds_order',
          refunded: sofar?.amount ?? 0,
          total: order.total,
        });
      }
      const refund = await this.refunds.owe(tx, {
        order,
        amount: input.amount,
        reason: `goodwill: ${input.reason}`,
      });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'order.refund',
          entity: 'refund',
          entityId: refund.id,
          after: {
            orderId: order.id,
            amount: input.amount,
            reason: input.reason,
            method: refund.method,
          },
          ip: actor.ip,
        },
        tx,
      );
      return refund;
    });
    await this.refunds.kick(row);
    return toRefundView(row);
  }

  private async orderInMarket(market: MarketRecord, orderId: string): Promise<OrderWithItems> {
    if (!/^[0-9a-f-]{36}$/.test(orderId)) throw new NotFoundException('Order not found');
    const order = await this.orders.findWithItems(orderId);
    if (!order || order.market.trim() !== market.code) {
      throw new NotFoundException('Order not found');
    }
    return order;
  }
}

/** Shoppers rarely fill in a profile name, so the name on the delivery address stands in. */
function customerView(user: UserRow, addressName: string): AdminOrderCustomerView {
  return { id: user.id, phone: user.phone, name: user.name ?? addressName, email: user.email };
}
