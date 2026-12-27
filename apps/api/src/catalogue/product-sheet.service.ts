import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { marketCodes } from '@kapda/catalog';
import type { MarketCode } from '@kapda/catalog';
import { and, eq, inArray } from 'drizzle-orm';

import { AuditService } from '../audit/audit.service';
import { APP_CONFIG } from '../config/config';
import type { AppConfig } from '../config/config';
import { assertCatalogueEditable } from '../sync/catalogue-managed';
import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { products, stockLevels, variantPrices, variants } from '../db/schema';
import { uuidv7 } from '../db/uuid';
import { InventoryService, SoldOutError } from '../inventory/inventory.service';
import type { Tx } from '../orders/orders.service';
import type { StaffActor } from './admin-products.service';
import { CatalogueEvents } from './catalogue.events';
import { parseCsv, toCsv } from './csv';

export const SHEET_MAX_BYTES = 5 * 1024 * 1024;
const SHEET_MAX_ROWS = 5000;
const IMPORT_REASON = 'import';

export interface SheetError {
  /** 1-based line in the sheet, the header being row 1. */
  row: number;
  column: string;
  message: string;
}

export interface ImportReport {
  rows: number;
  variantsCreated: number;
  variantsUpdated: number;
  pricesSet: number;
  stockAdjusted: number;
  errors: SheetError[];
}

const FIXED_COLUMNS = [
  'sku',
  'product_slug',
  'product_title',
  'size',
  'colour',
  'barcode',
  'weight_g',
  'active',
] as const;
export const SHEET_COLUMNS: readonly string[] = [
  ...FIXED_COLUMNS,
  ...marketCodes.flatMap((m) => [`price_${m}`, `mrp_${m}`]),
  'stock_on_hand',
];

interface ParsedRow {
  row: number;
  sku: string;
  slug: string;
  size: string;
  colour: string;
  barcode: string | null | undefined;
  weightG: number | undefined;
  active: boolean | undefined;
  prices: Partial<Record<MarketCode, { price: number; mrp: number }>>;
  stock: number | undefined;
}

/**
 * Product sheets (STK-13): one row per variant. Export is the whole catalogue with prices for
 * every market and stock on hand in the requesting market's warehouse. Import validates every
 * row first and writes nothing unless the whole sheet is clean; stock changes go through the
 * inventory service as adjustments so each one leaves a `stock_movements` row.
 */
@Injectable()
export class ProductSheetService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    private readonly inventory: InventoryService,
    private readonly audit: AuditService,
    private readonly events: CatalogueEvents,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async exportCsv(market: MarketCode): Promise<string> {
    const warehouse = await this.inventory.warehouseFor(market);
    const rows = await this.db
      .select({ variant: variants, slug: products.slug, title: products.title })
      .from(variants)
      .innerJoin(products, eq(products.id, variants.productId))
      .orderBy(products.slug, variants.position, variants.sku);
    const ids = rows.map((r) => r.variant.id);
    const [priceRows, stockRows] = ids.length
      ? await Promise.all([
          this.db.select().from(variantPrices).where(inArray(variantPrices.variantId, ids)),
          this.db
            .select({ variantId: stockLevels.variantId, onHand: stockLevels.onHand })
            .from(stockLevels)
            .where(
              and(inArray(stockLevels.variantId, ids), eq(stockLevels.warehouseId, warehouse.id)),
            ),
        ])
      : [[], []];
    const prices = new Map(priceRows.map((p) => [`${p.variantId}:${p.market.trim()}`, p]));
    const stock = new Map(stockRows.map((s) => [s.variantId, s.onHand]));
    return toCsv([
      SHEET_COLUMNS,
      ...rows.map(({ variant: v, slug, title }) => [
        v.sku,
        slug,
        title,
        v.size,
        v.colour,
        v.barcode,
        v.weightG,
        v.active,
        ...marketCodes.flatMap((m) => {
          const p = prices.get(`${v.id}:${m}`);
          return [p?.price ?? null, p?.mrp ?? null];
        }),
        stock.get(v.id) ?? 0,
      ]),
    ]);
  }

  async importCsv(
    market: MarketCode,
    text: string,
    actor: StaffActor,
    dryRun = false,
  ): Promise<ImportReport> {
    assertCatalogueEditable(this.config);
    const table = parseCsv(text).filter((r) => r.some((c) => c.trim() !== ''));
    const header = table[0]?.map((h) => h.trim());
    if (!header) throw sheetError([{ row: 1, column: 'sku', message: 'The sheet is empty' }]);
    const missing = ['sku'].filter((c) => !header.includes(c));
    if (missing.length) {
      throw sheetError(missing.map((c) => ({ row: 1, column: c, message: `Missing column ${c}` })));
    }
    if (table.length - 1 > SHEET_MAX_ROWS) {
      throw sheetError([
        { row: 1, column: 'sku', message: `At most ${SHEET_MAX_ROWS} rows per import` },
      ]);
    }
    const col = (row: string[], name: string) => {
      const i = header.indexOf(name);
      return i < 0 ? '' : (row[i] ?? '').trim();
    };

    const errors: SheetError[] = [];
    const parsed: ParsedRow[] = [];
    const seen = new Set<string>();
    table.slice(1).forEach((cells, i) => {
      const row = i + 2;
      const sku = col(cells, 'sku');
      if (!sku) return errors.push({ row, column: 'sku', message: 'SKU is required' });
      if (seen.has(sku)) return errors.push({ row, column: 'sku', message: 'SKU appears twice' });
      seen.add(sku);
      const entry: ParsedRow = {
        row,
        sku,
        slug: col(cells, 'product_slug'),
        size: col(cells, 'size'),
        colour: col(cells, 'colour'),
        barcode: header.includes('barcode') ? col(cells, 'barcode') || undefined : undefined,
        weightG: undefined,
        active: undefined,
        prices: {},
        stock: undefined,
      };
      const weight = col(cells, 'weight_g');
      if (weight !== '') {
        const n = Number(weight);
        if (!Number.isInteger(n) || n < 0 || n > 50_000) {
          errors.push({ row, column: 'weight_g', message: 'Whole grams, 0 to 50000' });
        } else entry.weightG = n;
      }
      const active = col(cells, 'active').toLowerCase();
      if (active !== '') {
        if (active !== 'true' && active !== 'false') {
          errors.push({ row, column: 'active', message: 'true or false' });
        } else entry.active = active === 'true';
      }
      for (const m of marketCodes) {
        const price = col(cells, `price_${m}`);
        const mrp = col(cells, `mrp_${m}`);
        if (price === '' && mrp === '') continue;
        const p = Number(price);
        const q = Number(mrp);
        if (price === '' || mrp === '') {
          errors.push({ row, column: `price_${m}`, message: `Give both price_${m} and mrp_${m}` });
        } else if (!Number.isInteger(p) || p < 0 || !Number.isInteger(q) || q < 0) {
          errors.push({ row, column: `price_${m}`, message: 'Whole minor units (paise or fils)' });
        } else if (p > q) {
          errors.push({ row, column: `price_${m}`, message: 'Price must not exceed MRP' });
        } else entry.prices[m] = { price: p, mrp: q };
      }
      const stock = col(cells, 'stock_on_hand');
      if (stock !== '') {
        const n = Number(stock);
        if (!Number.isInteger(n) || n < 0) {
          errors.push({ row, column: 'stock_on_hand', message: 'A whole number of units' });
        } else entry.stock = n;
      }
      parsed.push(entry);
    });

    // Resolve every SKU and slug in two queries, then check each row against what exists.
    const existing = parsed.length
      ? await this.db
          .select({
            id: variants.id,
            sku: variants.sku,
            productId: variants.productId,
            slug: products.slug,
          })
          .from(variants)
          .innerJoin(products, eq(products.id, variants.productId))
          .where(
            inArray(
              variants.sku,
              parsed.map((p) => p.sku),
            ),
          )
      : [];
    const bySku = new Map(existing.map((v) => [v.sku, v]));
    const slugs = [...new Set(parsed.map((p) => p.slug).filter(Boolean))];
    const productRows = slugs.length
      ? await this.db
          .select({ id: products.id, slug: products.slug })
          .from(products)
          .where(inArray(products.slug, slugs))
      : [];
    const bySlug = new Map(productRows.map((p) => [p.slug, p.id]));
    for (const entry of parsed) {
      const found = bySku.get(entry.sku);
      if (found) {
        if (entry.slug && entry.slug !== found.slug) {
          errors.push({
            row: entry.row,
            column: 'product_slug',
            message: 'This SKU belongs to another product',
          });
        }
        continue;
      }
      if (!entry.slug) {
        errors.push({
          row: entry.row,
          column: 'product_slug',
          message: 'New SKUs need a product_slug',
        });
      } else if (!bySlug.has(entry.slug)) {
        errors.push({
          row: entry.row,
          column: 'product_slug',
          message: `No product with slug ${entry.slug}`,
        });
      }
      if (!entry.size)
        errors.push({ row: entry.row, column: 'size', message: 'New SKUs need a size' });
      if (!entry.colour)
        errors.push({ row: entry.row, column: 'colour', message: 'New SKUs need a colour' });
    }
    errors.sort((a, b) => a.row - b.row || a.column.localeCompare(b.column));
    if (errors.length) throw sheetError(errors);

    const report: ImportReport = {
      rows: parsed.length,
      variantsCreated: 0,
      variantsUpdated: 0,
      pricesSet: 0,
      stockAdjusted: 0,
      errors: [],
    };
    if (dryRun) return report;

    const warehouse = await this.inventory.warehouseFor(market);
    const touched = new Set<string>();
    try {
      await this.db.transaction(async (tx) => {
        for (const entry of parsed) {
          let variantId: string;
          let productId: string;
          const found = bySku.get(entry.sku);
          if (found) {
            variantId = found.id;
            productId = found.productId;
            const patch = {
              ...(entry.size ? { size: entry.size } : {}),
              ...(entry.colour ? { colour: entry.colour } : {}),
              ...(entry.barcode !== undefined ? { barcode: entry.barcode } : {}),
              ...(entry.weightG !== undefined ? { weightG: entry.weightG } : {}),
              ...(entry.active !== undefined ? { active: entry.active } : {}),
            };
            if (Object.keys(patch).length) {
              await tx
                .update(variants)
                .set({ ...patch, updatedAt: new Date() })
                .where(eq(variants.id, variantId));
            }
            report.variantsUpdated++;
          } else {
            variantId = uuidv7();
            productId = bySlug.get(entry.slug)!;
            await tx.insert(variants).values({
              id: variantId,
              productId,
              sku: entry.sku,
              size: entry.size,
              colour: entry.colour,
              barcode: entry.barcode ?? null,
              weightG: entry.weightG ?? 0,
              active: entry.active ?? true,
            });
            report.variantsCreated++;
          }
          touched.add(productId);
          for (const m of marketCodes) {
            const p = entry.prices[m];
            if (!p) continue;
            await tx
              .insert(variantPrices)
              .values({ variantId, market: m, ...p })
              .onConflictDoUpdate({
                target: [variantPrices.variantId, variantPrices.market],
                set: p,
              });
            report.pricesSet++;
          }
          if (entry.stock !== undefined) {
            const delta = entry.stock - (await this.onHand(tx, variantId, warehouse.id));
            if (delta !== 0) {
              try {
                await this.inventory.adjust(tx, {
                  warehouseId: warehouse.id,
                  variantId,
                  delta,
                  reason: IMPORT_REASON,
                  actorId: actor.id,
                });
              } catch (err) {
                if (err instanceof SoldOutError) {
                  throw sheetError([
                    {
                      row: entry.row,
                      column: 'stock_on_hand',
                      message: 'Stock cannot go below what is reserved',
                    },
                  ]);
                }
                throw err;
              }
              report.stockAdjusted++;
            }
          }
        }
        await this.audit.record(
          {
            actorId: actor.id,
            action: 'product.import',
            entity: 'product_sheet',
            entityId: market,
            after: { ...report, products: touched.size },
            ip: actor.ip,
          },
          tx,
        );
      });
    } catch (err) {
      throw translateImportError(err);
    }
    await Promise.all([...touched].map((id) => this.events.productChanged(id)));
    return report;
  }

  private async onHand(tx: Tx, variantId: string, warehouseId: string): Promise<number> {
    const [row] = await tx
      .select({ onHand: stockLevels.onHand })
      .from(stockLevels)
      .where(and(eq(stockLevels.variantId, variantId), eq(stockLevels.warehouseId, warehouseId)));
    return row?.onHand ?? 0;
  }
}

function sheetError(errors: SheetError[]): BadRequestException {
  return new BadRequestException({
    statusCode: 400,
    error: 'Bad Request',
    message: 'The sheet has errors; nothing was imported',
    errors,
  });
}

function translateImportError(err: unknown): unknown {
  if (err instanceof BadRequestException) return err;
  const code =
    (err as { code?: string; cause?: { code?: string } }).code ??
    (err as { cause?: { code?: string } }).cause?.code;
  if (code === '23505')
    return sheetError([{ row: 1, column: 'sku', message: 'A SKU in the sheet already exists' }]);
  return err;
}
