import { Inject, Injectable } from '@nestjs/common';
import type { OrderStatusView, SalesReportView } from '@kapda/catalog';
import { and, eq, gte, lte, ne, sql } from 'drizzle-orm';

import { toCsv } from '../catalogue/csv';
import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { orderItems, orders, products, refunds, returns, variants } from '../db/schema';
import type { MarketRecord } from '../market/market.types';

/**
 * Sales report (ADM-3) for one market and window of placed_at days. Orders count once placed
 * (any status but pending payment); cancellations are shown beside the gross figures rather
 * than netted off, so the day's revenue matches what the shop took that day.
 */
@Injectable()
export class SalesReportService {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  async report(market: MarketRecord, from: Date, to: Date): Promise<SalesReportView> {
    const end = endOfDay(to);
    const placed = and(
      eq(orders.market, market.code),
      ne(orders.status, 'pending_payment'),
      gte(orders.placedAt, from),
      lte(orders.placedAt, end),
    );
    const day = sql<string>`to_char(${orders.placedAt} at time zone 'UTC', 'YYYY-MM-DD')`;
    const isCancelled = sql`case when ${orders.status} = 'cancelled' then 1 else 0 end`;
    const count = sql<number>`count(*)`.mapWith(Number);
    const revenue = sql<number>`coalesce(sum(${orders.total}), 0)`.mapWith(Number);

    const byDayRows = await this.db
      .select({
        day,
        orders: count,
        revenue,
        discounts:
          sql<number>`coalesce(sum(${orders.productDiscount} + ${orders.couponDiscount}), 0)`.mapWith(
            Number,
          ),
        delivery: sql<number>`coalesce(sum(${orders.deliveryFee}), 0)`.mapWith(Number),
        tax: sql<number>`coalesce(sum(${orders.taxTotal}), 0)`.mapWith(Number),
        cancelledOrders: sql<number>`coalesce(sum(${isCancelled}), 0)`.mapWith(Number),
        cancelledAmount: sql<number>`coalesce(sum(${isCancelled} * ${orders.total}), 0)`.mapWith(
          Number,
        ),
      })
      .from(orders)
      .where(placed)
      .groupBy(day)
      .orderBy(day);

    const unitsByDay = await this.db
      .select({ day, units: sql<number>`coalesce(sum(${orderItems.quantity}), 0)`.mapWith(Number) })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .where(placed)
      .groupBy(day);
    const unitsFor = new Map(unitsByDay.map((u) => [u.day, u.units]));

    const byStatusRows = await this.db
      .select({ status: orders.status, orders: count, revenue })
      .from(orders)
      .where(placed)
      .groupBy(orders.status);
    const byMethodRows = await this.db
      .select({ method: orders.paymentMethod, orders: count, revenue })
      .from(orders)
      .where(placed)
      .groupBy(orders.paymentMethod);

    const topProducts = await this.db
      .select({
        productId: products.id,
        title: products.title,
        units: sql<number>`coalesce(sum(${orderItems.quantity}), 0)`.mapWith(Number),
        revenue:
          sql<number>`coalesce(sum(${orderItems.quantity} * ${orderItems.unitPrice}), 0)`.mapWith(
            Number,
          ),
      })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .innerJoin(variants, eq(variants.id, orderItems.variantId))
      .innerJoin(products, eq(products.id, variants.productId))
      .where(and(placed, ne(orders.status, 'cancelled')))
      .groupBy(products.id, products.title)
      .orderBy(sql`sum(${orderItems.quantity}) desc`)
      .limit(20);

    const returnRows = await this.db
      .select({ status: returns.status, n: count })
      .from(returns)
      .innerJoin(orders, eq(orders.id, returns.orderId))
      .where(
        and(
          eq(orders.market, market.code),
          gte(returns.requestedAt, from),
          lte(returns.requestedAt, end),
        ),
      )
      .groupBy(returns.status);
    const [refundRow] = await this.db
      .select({
        count,
        amount: sql<number>`coalesce(sum(${refunds.amount}), 0)`.mapWith(Number),
        refundedAmount:
          sql<number>`coalesce(sum(case when ${refunds.status} = 'refunded' then ${refunds.amount} else 0 end), 0)`.mapWith(
            Number,
          ),
      })
      .from(refunds)
      .innerJoin(orders, eq(orders.id, refunds.orderId))
      .where(
        and(
          eq(orders.market, market.code),
          gte(refunds.createdAt, from),
          lte(refunds.createdAt, end),
        ),
      );

    const byDay = byDayRows.map((r) => ({ ...r, units: unitsFor.get(r.day) ?? 0 }));
    const totals = byDay.reduce(
      (t, r) => ({
        orders: t.orders + r.orders,
        units: t.units + r.units,
        revenue: t.revenue + r.revenue,
        discounts: t.discounts + r.discounts,
        delivery: t.delivery + r.delivery,
        tax: t.tax + r.tax,
        cancelled: {
          orders: t.cancelled.orders + r.cancelledOrders,
          amount: t.cancelled.amount + r.cancelledAmount,
        },
      }),
      {
        orders: 0,
        units: 0,
        revenue: 0,
        discounts: 0,
        delivery: 0,
        tax: 0,
        cancelled: { orders: 0, amount: 0 },
      },
    );
    const byStatus: SalesReportView['byStatus'] = {};
    for (const r of byStatusRows) {
      byStatus[r.status as OrderStatusView] = { orders: r.orders, revenue: r.revenue };
    }
    const byPaymentMethod: SalesReportView['byPaymentMethod'] = {
      online: { orders: 0, revenue: 0 },
      cod: { orders: 0, revenue: 0 },
    };
    for (const r of byMethodRows)
      byPaymentMethod[r.method] = { orders: r.orders, revenue: r.revenue };
    const returnsOut = { requested: 0, approved: 0, received: 0, refunded: 0, rejected: 0 };
    for (const r of returnRows) {
      if (r.status in returnsOut) returnsOut[r.status as keyof typeof returnsOut] += r.n;
      else returnsOut.approved += r.n; // picked_up sits between approved and received
    }
    return {
      market: market.code,
      currency: market.currency,
      from: isoDay(from),
      to: isoDay(to),
      totals,
      byDay,
      byStatus,
      byPaymentMethod,
      topProducts,
      returns: returnsOut,
      refunds: {
        count: refundRow?.count ?? 0,
        amount: refundRow?.amount ?? 0,
        refundedAmount: refundRow?.refundedAmount ?? 0,
      },
    };
  }

  /** The by-day table as a spreadsheet; money stays in minor units so sums are exact. */
  async csv(market: MarketRecord, from: Date, to: Date): Promise<string> {
    const report = await this.report(market, from, to);
    return toCsv([
      [
        'day',
        'orders',
        'units',
        'revenue',
        'discounts',
        'delivery',
        'tax',
        'cancelled_orders',
        'cancelled_amount',
      ],
      ...report.byDay.map((d) => [
        d.day,
        d.orders,
        d.units,
        d.revenue,
        d.discounts,
        d.delivery,
        d.tax,
        d.cancelledOrders,
        d.cancelledAmount,
      ]),
    ]);
  }
}

function endOfDay(d: Date): Date {
  const end = new Date(d);
  end.setUTCHours(23, 59, 59, 999);
  return end;
}

function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}
