import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type {
  AgeingReportView,
  MovementsReportView,
  SellThroughReportView,
  SlowMoversReportView,
  StockReportView,
} from '@kapda/catalog';
import { and, desc, eq, gt, gte, inArray, lte, sql } from 'drizzle-orm';

import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import {
  categories,
  orderItems,
  orders,
  products,
  stockLevels,
  stockMovements,
  variants,
} from '../db/schema';
import type { MarketRecord } from '../market/market.types';
import { InventoryService } from './inventory.service';

const DAY_MS = 86_400_000;
const AGE_BUCKETS: AgeingReportView['buckets'][number]['label'][] = [
  '0-30',
  '31-60',
  '61-90',
  '90+',
];

/** Statuses that count as a sale: the order was placed and not cancelled. */
const SOLD_STATUSES = [
  'placed',
  'packed',
  'shipped',
  'delivered',
  'return_requested',
  'closed',
] as const;

/**
 * Inventory reports (STK-12) for the market's warehouse. Everything is read from stock_levels,
 * stock_movements and orders; values use the weighted average cost the receipts maintain.
 */
@Injectable()
export class InventoryReportsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    private readonly inventory: InventoryService,
  ) {}

  async stock(market: MarketRecord): Promise<StockReportView> {
    const warehouse = await this.inventory.warehouseFor(market.code);
    const rows = await this.db
      .select({
        categoryId: products.categoryId,
        name: categories.name,
        skus: sql<number>`count(*)`.mapWith(Number),
        onHand: sql<number>`coalesce(sum(${stockLevels.onHand}), 0)`.mapWith(Number),
        reserved: sql<number>`coalesce(sum(${stockLevels.reserved}), 0)`.mapWith(Number),
        value:
          sql<number>`coalesce(sum(${stockLevels.onHand} * ${stockLevels.avgCost}), 0)`.mapWith(
            Number,
          ),
      })
      .from(stockLevels)
      .innerJoin(variants, eq(variants.id, stockLevels.variantId))
      .innerJoin(products, eq(products.id, variants.productId))
      .leftJoin(categories, eq(categories.id, products.categoryId))
      .where(eq(stockLevels.warehouseId, warehouse.id))
      .groupBy(products.categoryId, categories.name)
      .orderBy(desc(sql`sum(${stockLevels.onHand} * ${stockLevels.avgCost})`));
    const totals = rows.reduce(
      (t, r) => ({
        skus: t.skus + r.skus,
        onHand: t.onHand + r.onHand,
        reserved: t.reserved + r.reserved,
        available: t.available + r.onHand - r.reserved,
        value: t.value + r.value,
      }),
      { skus: 0, onHand: 0, reserved: 0, available: 0, value: 0 },
    );
    return {
      market: market.code,
      currency: market.currency,
      generatedAt: new Date().toISOString(),
      totals,
      byCategory: rows.map((r) => ({
        categoryId: r.categoryId,
        name: r.name ?? 'Uncategorised',
        skus: r.skus,
        onHand: r.onHand,
        reserved: r.reserved,
        value: r.value,
      })),
    };
  }

  async movements(
    market: MarketRecord,
    from: Date,
    to: Date,
    type: string | undefined,
  ): Promise<MovementsReportView> {
    const warehouse = await this.inventory.warehouseFor(market.code);
    const end = endOfDay(to);
    const day = sql<string>`to_char(${stockMovements.at} at time zone 'UTC', 'YYYY-MM-DD')`;
    const units = sql<number>`sum(abs(${stockMovements.qty}))`.mapWith(Number);
    const value =
      sql<number>`sum(abs(${stockMovements.qty}) * coalesce(${stockMovements.unitCost}, ${stockLevels.avgCost}, 0))`.mapWith(
        Number,
      );
    const rows = await this.db
      .select({
        day,
        type: stockMovements.type,
        count: sql<number>`count(*)`.mapWith(Number),
        units,
        value,
      })
      .from(stockMovements)
      .leftJoin(
        stockLevels,
        and(
          eq(stockLevels.variantId, stockMovements.variantId),
          eq(stockLevels.warehouseId, stockMovements.warehouseId),
        ),
      )
      .where(
        and(
          eq(stockMovements.warehouseId, warehouse.id),
          gte(stockMovements.at, from),
          lte(stockMovements.at, end),
          type
            ? eq(stockMovements.type, type as (typeof stockMovements.type.enumValues)[number])
            : undefined,
        ),
      )
      .groupBy(day, stockMovements.type)
      .orderBy(day, stockMovements.type);
    const byType: MovementsReportView['byType'] = {};
    for (const r of rows) {
      const t = (byType[r.type] ??= { count: 0, units: 0, value: 0 });
      t.count += r.count;
      t.units += r.units;
      t.value += r.value;
    }
    return {
      market: market.code,
      currency: market.currency,
      from: isoDay(from),
      to: isoDay(to),
      byType,
      byDay: rows.map((r) => ({
        day: r.day,
        type: r.type,
        count: r.count,
        units: r.units,
        value: r.value,
      })),
    };
  }

  /** SKUs with stock and no sale movement in the last `days`. */
  async slowMovers(market: MarketRecord, days: number): Promise<SlowMoversReportView> {
    const warehouse = await this.inventory.warehouseFor(market.code);
    const since = new Date(Date.now() - days * DAY_MS);
    const lastByType = (kind: 'sale' | 'receipt') =>
      this.db
        .select({
          variantId: stockMovements.variantId,
          at: sql<Date>`max(${stockMovements.at})`.as(`last_${kind}`),
        })
        .from(stockMovements)
        .where(and(eq(stockMovements.warehouseId, warehouse.id), eq(stockMovements.type, kind)))
        .groupBy(stockMovements.variantId)
        .as(`last_${kind}`);
    const sales = lastByType('sale');
    const receipts = lastByType('receipt');
    const rows = await this.db
      .select({
        variantId: stockLevels.variantId,
        sku: variants.sku,
        productTitle: products.title,
        size: variants.size,
        colour: variants.colour,
        onHand: stockLevels.onHand,
        avgCost: stockLevels.avgCost,
        lastSaleAt: sales.at,
        lastReceiptAt: receipts.at,
      })
      .from(stockLevels)
      .innerJoin(variants, eq(variants.id, stockLevels.variantId))
      .innerJoin(products, eq(products.id, variants.productId))
      .leftJoin(sales, eq(sales.variantId, stockLevels.variantId))
      .leftJoin(receipts, eq(receipts.variantId, stockLevels.variantId))
      .where(and(eq(stockLevels.warehouseId, warehouse.id), gt(stockLevels.onHand, 0)))
      .orderBy(desc(sql`${stockLevels.onHand} * ${stockLevels.avgCost}`))
      .limit(1000);
    const items = rows
      .filter((r) => !r.lastSaleAt || new Date(r.lastSaleAt) < since)
      .slice(0, 200)
      .map((r) => ({
        variantId: r.variantId,
        sku: r.sku,
        productTitle: r.productTitle,
        size: r.size,
        colour: r.colour,
        onHand: r.onHand,
        value: r.onHand * r.avgCost,
        lastSaleAt: r.lastSaleAt ? new Date(r.lastSaleAt).toISOString() : null,
        lastReceiptAt: r.lastReceiptAt ? new Date(r.lastReceiptAt).toISOString() : null,
      }));
    return { market: market.code, currency: market.currency, days, items };
  }

  /** Units sold in the window against what is still on hand, per product. */
  async sellThrough(market: MarketRecord, from: Date, to: Date): Promise<SellThroughReportView> {
    const warehouse = await this.inventory.warehouseFor(market.code);
    const end = endOfDay(to);
    const onHandRows = await this.db
      .select({
        productId: products.id,
        title: products.title,
        onHand: sql<number>`coalesce(sum(${stockLevels.onHand}), 0)`.mapWith(Number),
      })
      .from(stockLevels)
      .innerJoin(variants, eq(variants.id, stockLevels.variantId))
      .innerJoin(products, eq(products.id, variants.productId))
      .where(eq(stockLevels.warehouseId, warehouse.id))
      .groupBy(products.id, products.title);
    const soldRows = await this.db
      .select({
        productId: products.id,
        title: products.title,
        sold: sql<number>`coalesce(sum(${orderItems.quantity}), 0)`.mapWith(Number),
      })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .innerJoin(variants, eq(variants.id, orderItems.variantId))
      .innerJoin(products, eq(products.id, variants.productId))
      .where(
        and(
          eq(orders.market, market.code),
          inArray(orders.status, [...SOLD_STATUSES]),
          gte(orders.placedAt, from),
          lte(orders.placedAt, end),
        ),
      )
      .groupBy(products.id, products.title);
    const byProduct = new Map<string, { title: string; sold: number; onHand: number }>();
    for (const r of onHandRows)
      byProduct.set(r.productId, { title: r.title, sold: 0, onHand: r.onHand });
    for (const r of soldRows) {
      const p = byProduct.get(r.productId) ?? { title: r.title, sold: 0, onHand: 0 };
      p.sold += r.sold;
      byProduct.set(r.productId, p);
    }
    const items = [...byProduct]
      .map(([productId, p]) => ({
        productId,
        title: p.title,
        sold: p.sold,
        onHand: p.onHand,
        sellThroughBp: bp(p.sold, p.onHand),
      }))
      .sort((a, b) => b.sellThroughBp - a.sellThroughBp || b.sold - a.sold);
    const sold = items.reduce((s, i) => s + i.sold, 0);
    const onHand = items.reduce((s, i) => s + i.onHand, 0);
    return {
      market: market.code,
      from: isoDay(from),
      to: isoDay(to),
      totals: { sold, onHand, sellThroughBp: bp(sold, onHand) },
      items,
    };
  }

  /** Stock on hand by the age of each SKU's last receipt. */
  async ageing(market: MarketRecord): Promise<AgeingReportView> {
    const warehouse = await this.inventory.warehouseFor(market.code);
    const receipts = this.db
      .select({
        variantId: stockMovements.variantId,
        at: sql<Date>`max(${stockMovements.at})`.as('last_receipt'),
      })
      .from(stockMovements)
      .where(and(eq(stockMovements.warehouseId, warehouse.id), eq(stockMovements.type, 'receipt')))
      .groupBy(stockMovements.variantId)
      .as('receipts');
    const rows = await this.db
      .select({
        variantId: stockLevels.variantId,
        sku: variants.sku,
        productTitle: products.title,
        onHand: stockLevels.onHand,
        avgCost: stockLevels.avgCost,
        lastReceiptAt: receipts.at,
      })
      .from(stockLevels)
      .innerJoin(variants, eq(variants.id, stockLevels.variantId))
      .innerJoin(products, eq(products.id, variants.productId))
      .leftJoin(receipts, eq(receipts.variantId, stockLevels.variantId))
      .where(and(eq(stockLevels.warehouseId, warehouse.id), gt(stockLevels.onHand, 0)));
    const now = Date.now();
    const items = rows
      .map((r) => {
        const last = r.lastReceiptAt ? new Date(r.lastReceiptAt) : null;
        const ageDays = last ? Math.floor((now - last.getTime()) / DAY_MS) : 999;
        return {
          variantId: r.variantId,
          sku: r.sku,
          productTitle: r.productTitle,
          onHand: r.onHand,
          value: r.onHand * r.avgCost,
          ageDays,
          lastReceiptAt: last?.toISOString() ?? null,
        };
      })
      .sort((a, b) => b.ageDays - a.ageDays || b.value - a.value);
    const buckets = AGE_BUCKETS.map((label) => ({ label, skus: 0, onHand: 0, value: 0 }));
    for (const i of items) {
      const b = buckets[i.ageDays <= 30 ? 0 : i.ageDays <= 60 ? 1 : i.ageDays <= 90 ? 2 : 3]!;
      b.skus += 1;
      b.onHand += i.onHand;
      b.value += i.value;
    }
    return { market: market.code, currency: market.currency, buckets, items: items.slice(0, 200) };
  }
}

function bp(sold: number, onHand: number): number {
  const base = sold + onHand;
  return base === 0 ? 0 : Math.round((sold * 10_000) / base);
}

function endOfDay(d: Date): Date {
  const end = new Date(d);
  end.setUTCHours(23, 59, 59, 999);
  return end;
}

function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** `YYYY-MM-DD` as a UTC midnight, or 400. */
export function parseDay(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new BadRequestException('Dates are YYYY-MM-DD');
  const d = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) throw new BadRequestException('Dates are YYYY-MM-DD');
  return d;
}
