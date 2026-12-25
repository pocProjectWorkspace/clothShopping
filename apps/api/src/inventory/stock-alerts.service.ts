import { Inject, Injectable, Logger } from '@nestjs/common';
import type { OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { t } from '@kapda/catalog';
import type { MarketCode, StockAlertView } from '@kapda/catalog';
import { Worker } from 'bullmq';
import type { ConnectionOptions } from 'bullmq';
import { and, desc, eq, inArray, isNull, isNotNull, sql } from 'drizzle-orm';

import { APP_CONFIG } from '../config/config';
import type { AppConfig } from '../config/config';
import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { markets, products, stockAlerts, stockLevels, variants } from '../db/schema';
import type { StockAlertRow } from '../db/schema';
import { uuidv7 } from '../db/uuid';
import {
  INVENTORY_QUEUE,
  INVENTORY_QUEUE_NAME,
  QUEUE_CONNECTION,
  QUEUE_PREFIX,
} from '../jobs/queue.module';
import type { InventoryQueue } from '../jobs/queue.module';
import type { MarketRecord } from '../market/market.types';
import { EMAIL_PROVIDERS } from '../notifications/channels';
import type { ChannelProviders, EmailProvider } from '../notifications/channels';
import { InventoryService } from './inventory.service';

/** How often the sweep looks at every SKU. Stock moves in bursts; five minutes is plenty. */
export const ALERT_SWEEP_EVERY_MS = 5 * 60_000;

export interface SweepResult {
  opened: number;
  resolved: number;
  emailed: number;
}

/**
 * Low-stock and out-of-stock alerts (STK-10). A periodic sweep compares every SKU's available
 * units with its reorder point, opens one alert per SKU and kind, resolves alerts whose cause
 * has gone, and mails the newly opened ones in a single digest when an inbox is configured.
 */
@Injectable()
export class StockAlertsService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger(StockAlertsService.name);
  private worker: Worker | undefined;

  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(INVENTORY_QUEUE) private readonly queue: InventoryQueue,
    @Inject(QUEUE_CONNECTION) private readonly connection: ConnectionOptions,
    @Inject(QUEUE_PREFIX) private readonly prefix: string,
    @Inject(EMAIL_PROVIDERS) private readonly email: ChannelProviders<EmailProvider>,
    private readonly inventory: InventoryService,
  ) {}

  async sweep(market: MarketCode): Promise<SweepResult> {
    const warehouse = await this.inventory.warehouseFor(market);
    const levels = await this.db
      .select({
        variantId: stockLevels.variantId,
        available: sql<number>`${stockLevels.onHand} - ${stockLevels.reserved}`.mapWith(Number),
        reorderPoint: stockLevels.reorderPoint,
      })
      .from(stockLevels)
      .innerJoin(variants, eq(variants.id, stockLevels.variantId))
      .where(and(eq(stockLevels.warehouseId, warehouse.id), eq(variants.active, true)));
    const open = await this.db
      .select()
      .from(stockAlerts)
      .where(and(eq(stockAlerts.warehouseId, warehouse.id), isNull(stockAlerts.resolvedAt)));

    const wanted = new Set<string>();
    const toOpen: { variantId: string; kind: 'low' | 'out'; available: number }[] = [];
    for (const l of levels) {
      const conditions: ('low' | 'out')[] = [];
      if (l.reorderPoint > 0 && l.available <= l.reorderPoint) conditions.push('low');
      if (l.available <= 0) conditions.push('out');
      for (const kind of conditions) {
        wanted.add(`${l.variantId}:${kind}`);
        if (!open.some((a) => a.variantId === l.variantId && a.kind === kind)) {
          toOpen.push({ variantId: l.variantId, kind, available: l.available });
        }
      }
    }
    const toResolve = open.filter((a) => !wanted.has(`${a.variantId}:${a.kind}`)).map((a) => a.id);

    const now = new Date();
    if (toOpen.length > 0) {
      await this.db
        .insert(stockAlerts)
        .values(
          toOpen.map((a) => ({ id: uuidv7(), warehouseId: warehouse.id, ...a, openedAt: now })),
        )
        .onConflictDoNothing();
    }
    if (toResolve.length > 0) {
      await this.db
        .update(stockAlerts)
        .set({ resolvedAt: now })
        .where(inArray(stockAlerts.id, toResolve));
    }
    const emailed = await this.mailUnsent(market, warehouse.id);
    return { opened: toOpen.length, resolved: toResolve.length, emailed };
  }

  /** One digest per sweep for alerts not yet mailed; a failed send leaves them for the next one. */
  private async mailUnsent(market: MarketCode, warehouseId: string): Promise<number> {
    const to = this.config.notifications.stockAlertEmail;
    if (!to) return 0;
    const rows = await this.rows(
      warehouseId,
      and(isNull(stockAlerts.emailedAt), isNull(stockAlerts.resolvedAt)),
    );
    if (rows.length === 0) return 0;
    const lines = rows.map((r) =>
      t(r.kind === 'low' ? 'alert.stock.low' : 'alert.stock.out', {
        sku: r.sku,
        title: r.productTitle,
        size: r.size,
        colour: r.colour,
        available: r.available,
        reorderPoint: r.reorderPoint,
        reorderQty: r.reorderQty,
      }),
    );
    const text = [
      t('alert.stock.intro', { market }),
      '',
      ...lines,
      '',
      t('alert.stock.outro', { url: `${this.config.notifications.webUrl}/inventory?low=1` }),
    ].join('\n');
    await this.email.for(market).send({
      to,
      subject: t('alert.stock.subject', { count: rows.length, market }),
      text,
      market,
    });
    await this.db
      .update(stockAlerts)
      .set({ emailedAt: new Date() })
      .where(
        inArray(
          stockAlerts.id,
          rows.map((r) => r.id),
        ),
      );
    return rows.length;
  }

  async list(
    market: MarketRecord,
    status: 'open' | 'resolved',
  ): Promise<{ items: StockAlertView[] }> {
    const warehouse = await this.inventory.warehouseFor(market.code);
    const rows = await this.rows(
      warehouse.id,
      status === 'open' ? isNull(stockAlerts.resolvedAt) : isNotNull(stockAlerts.resolvedAt),
    );
    return { items: rows };
  }

  private async rows(
    warehouseId: string,
    where: ReturnType<typeof and>,
  ): Promise<(StockAlertView & { id: string })[]> {
    const rows = await this.db
      .select({
        alert: stockAlerts,
        sku: variants.sku,
        size: variants.size,
        colour: variants.colour,
        productTitle: products.title,
        onHand: stockLevels.onHand,
        reserved: stockLevels.reserved,
        reorderPoint: stockLevels.reorderPoint,
        reorderQty: stockLevels.reorderQty,
      })
      .from(stockAlerts)
      .innerJoin(variants, eq(variants.id, stockAlerts.variantId))
      .innerJoin(products, eq(products.id, variants.productId))
      .leftJoin(
        stockLevels,
        and(
          eq(stockLevels.variantId, stockAlerts.variantId),
          eq(stockLevels.warehouseId, stockAlerts.warehouseId),
        ),
      )
      .where(and(eq(stockAlerts.warehouseId, warehouseId), where))
      .orderBy(desc(stockAlerts.openedAt))
      .limit(500);
    return rows.map((r) => toView(r.alert, r));
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      'sweep-alerts',
      { every: ALERT_SWEEP_EVERY_MS },
      { name: 'sweep-alerts' },
    );
    this.worker = new Worker(
      INVENTORY_QUEUE_NAME,
      async () => {
        const active = await this.db
          .select({ code: markets.code })
          .from(markets)
          .where(eq(markets.active, true));
        for (const m of active) {
          const result = await this.sweep(m.code.trim() as MarketCode);
          if (result.opened + result.resolved > 0) {
            this.log.log({ market: m.code.trim(), ...result }, 'stock alert sweep');
          }
        }
      },
      { connection: this.connection, prefix: this.prefix, concurrency: 1 },
    );
  }

  async onApplicationShutdown(): Promise<void> {
    await this.worker?.close();
  }
}

function toView(
  a: StockAlertRow,
  r: {
    sku: string;
    size: string;
    colour: string;
    productTitle: string;
    onHand: number | null;
    reserved: number | null;
    reorderPoint: number | null;
    reorderQty: number | null;
  },
): StockAlertView {
  return {
    id: a.id,
    variantId: a.variantId,
    sku: r.sku,
    productTitle: r.productTitle,
    size: r.size,
    colour: r.colour,
    kind: a.kind,
    available: (r.onHand ?? 0) - (r.reserved ?? 0),
    reorderPoint: r.reorderPoint ?? 0,
    reorderQty: r.reorderQty ?? 0,
    openedAt: a.openedAt.toISOString(),
    resolvedAt: a.resolvedAt?.toISOString() ?? null,
  };
}
