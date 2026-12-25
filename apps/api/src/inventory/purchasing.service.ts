import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  MarketCode,
  PurchaseOrderLineView,
  PurchaseOrderStatus,
  PurchaseOrderSummaryView,
  PurchaseOrderView,
  SupplierContact,
  SupplierView,
} from '@kapda/catalog';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';

import { AuditService } from '../audit/audit.service';
import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { products, purchaseOrderLines, purchaseOrders, suppliers, variants } from '../db/schema';
import type { PurchaseOrderLineRow, PurchaseOrderRow, SupplierRow } from '../db/schema';
import { uuidv7 } from '../db/uuid';
import type { MarketRecord } from '../market/market.types';
import type { Tx } from '../orders/orders.service';
import { InventoryService } from './inventory.service';
import type { Actor } from './stock-adjustments.service';

export interface SupplierInput {
  name?: string | undefined;
  contact?: SupplierContact | undefined;
  taxId?: string | null | undefined;
  active?: boolean | undefined;
}

export interface PurchaseOrderLineInput {
  variantId: string;
  qtyOrdered: number;
  unitCost: number;
}

export interface PurchaseOrderInput {
  supplierId?: string | undefined;
  expectedAt?: string | null | undefined;
  note?: string | null | undefined;
  lines?: PurchaseOrderLineInput[] | undefined;
}

/** Suppliers and purchase orders (STK-5). Receiving against a PO lives in GoodsReceiptsService. */
@Injectable()
export class PurchasingService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    private readonly inventory: InventoryService,
    private readonly audit: AuditService,
  ) {}

  // ---- suppliers -------------------------------------------------------------------------------

  async listSuppliers(market: MarketRecord, all: boolean): Promise<{ items: SupplierView[] }> {
    const rows = await this.db
      .select()
      .from(suppliers)
      .where(
        all
          ? eq(suppliers.market, market.code)
          : and(eq(suppliers.market, market.code), eq(suppliers.active, true)),
      )
      .orderBy(asc(suppliers.name));
    return { items: rows.map(supplierView) };
  }

  async getSupplier(market: MarketRecord, id: string): Promise<SupplierView> {
    return supplierView(await this.supplierRow(market.code, id));
  }

  async createSupplier(
    market: MarketRecord,
    input: SupplierInput,
    actor: Actor,
  ): Promise<SupplierView> {
    const name = input.name;
    if (!name) throw new BadRequestException('A supplier needs a name');
    const id = uuidv7();
    await this.db.transaction(async (tx) => {
      await tx.insert(suppliers).values({
        id,
        market: market.code,
        name,
        contact: input.contact ?? {},
        taxId: input.taxId ?? null,
        currency: market.currency,
        active: input.active ?? true,
      });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'supplier.create',
          entity: 'supplier',
          entityId: id,
          after: { name },
          ip: actor.ip,
        },
        tx,
      );
    });
    return this.getSupplier(market, id);
  }

  async updateSupplier(
    market: MarketRecord,
    id: string,
    input: SupplierInput,
    actor: Actor,
  ): Promise<SupplierView> {
    const before = await this.supplierRow(market.code, id);
    await this.db.transaction(async (tx) => {
      await tx
        .update(suppliers)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.contact !== undefined ? { contact: input.contact } : {}),
          ...(input.taxId !== undefined ? { taxId: input.taxId } : {}),
          ...(input.active !== undefined ? { active: input.active } : {}),
          updatedAt: new Date(),
        })
        .where(eq(suppliers.id, id));
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'supplier.update',
          entity: 'supplier',
          entityId: id,
          before: { name: before.name, active: before.active },
          after: { name: input.name ?? before.name, active: input.active ?? before.active },
          ip: actor.ip,
        },
        tx,
      );
    });
    return this.getSupplier(market, id);
  }

  private async supplierRow(market: MarketCode, id: string): Promise<SupplierRow> {
    const [row] = await this.db
      .select()
      .from(suppliers)
      .where(and(eq(suppliers.id, id), eq(suppliers.market, market)));
    if (!row) throw new NotFoundException('Supplier not found');
    return row;
  }

  // ---- purchase orders -------------------------------------------------------------------------

  async list(
    market: MarketRecord,
    status: PurchaseOrderStatus | undefined,
  ): Promise<{ items: PurchaseOrderSummaryView[] }> {
    const warehouse = await this.inventory.warehouseFor(market.code);
    const rows = await this.db
      .select({ po: purchaseOrders, supplierName: suppliers.name })
      .from(purchaseOrders)
      .innerJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId))
      .where(
        status
          ? and(eq(purchaseOrders.warehouseId, warehouse.id), eq(purchaseOrders.status, status))
          : eq(purchaseOrders.warehouseId, warehouse.id),
      )
      .orderBy(desc(purchaseOrders.createdAt))
      .limit(200);
    if (rows.length === 0) return { items: [] };
    const lines = await this.db
      .select()
      .from(purchaseOrderLines)
      .where(
        inArray(
          purchaseOrderLines.purchaseOrderId,
          rows.map((r) => r.po.id),
        ),
      );
    return {
      items: rows.map((r) =>
        summary(
          r.po,
          r.supplierName,
          lines.filter((l) => l.purchaseOrderId === r.po.id),
        ),
      ),
    };
  }

  async get(market: MarketRecord, id: string): Promise<PurchaseOrderView> {
    const warehouse = await this.inventory.warehouseFor(market.code);
    const [row] = await this.db
      .select({ po: purchaseOrders, supplierName: suppliers.name })
      .from(purchaseOrders)
      .innerJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId))
      .where(and(eq(purchaseOrders.id, id), eq(purchaseOrders.warehouseId, warehouse.id)));
    if (!row) throw new NotFoundException('Purchase order not found');
    const lines = await this.db
      .select({
        line: purchaseOrderLines,
        sku: variants.sku,
        barcode: variants.barcode,
        size: variants.size,
        colour: variants.colour,
        productTitle: products.title,
      })
      .from(purchaseOrderLines)
      .innerJoin(variants, eq(variants.id, purchaseOrderLines.variantId))
      .innerJoin(products, eq(products.id, variants.productId))
      .where(eq(purchaseOrderLines.purchaseOrderId, id))
      .orderBy(asc(purchaseOrderLines.position));
    const lineViews: PurchaseOrderLineView[] = lines.map((l) => ({
      id: l.line.id,
      variantId: l.line.variantId,
      sku: l.sku,
      barcode: l.barcode,
      productTitle: l.productTitle,
      size: l.size,
      colour: l.colour,
      qtyOrdered: l.line.qtyOrdered,
      qtyReceived: l.line.qtyReceived,
      unitCost: l.line.unitCost,
    }));
    return {
      ...summary(
        row.po,
        row.supplierName,
        lines.map((l) => l.line),
      ),
      note: row.po.note,
      lines: lineViews,
    };
  }

  async create(
    market: MarketRecord,
    input: PurchaseOrderInput,
    actor: Actor,
  ): Promise<PurchaseOrderView> {
    if (!input.supplierId) throw new BadRequestException('A supplier is required');
    if (!input.lines || input.lines.length === 0)
      throw new BadRequestException('Add at least one line');
    const supplier = await this.supplierRow(market.code, input.supplierId);
    const warehouse = await this.inventory.warehouseFor(market.code);
    await this.assertVariants(input.lines);
    const id = uuidv7();
    await this.db.transaction(async (tx) => {
      const number = await nextPurchaseOrderNumber(tx, market.code);
      await tx.insert(purchaseOrders).values({
        id,
        number,
        supplierId: supplier.id,
        warehouseId: warehouse.id,
        expectedAt: input.expectedAt ?? null,
        note: input.note ?? null,
        totalCost: total(input.lines!),
        createdBy: actor.id,
      });
      await this.writeLines(tx, id, input.lines!);
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'purchase_order.create',
          entity: 'purchase_order',
          entityId: id,
          after: { number, supplierId: supplier.id, lines: input.lines!.length },
          ip: actor.ip,
        },
        tx,
      );
    });
    return this.get(market, id);
  }

  /** Only a draft changes. Lines are replaced as a whole so the total always matches. */
  async update(
    market: MarketRecord,
    id: string,
    input: PurchaseOrderInput,
    actor: Actor,
  ): Promise<PurchaseOrderView> {
    if (input.lines !== undefined && input.lines.length === 0) {
      throw new BadRequestException('A purchase order needs at least one line');
    }
    if (input.supplierId) await this.supplierRow(market.code, input.supplierId);
    if (input.lines) await this.assertVariants(input.lines);
    const warehouse = await this.inventory.warehouseFor(market.code);
    await this.db.transaction(async (tx) => {
      const row = await this.lock(tx, warehouse.id, id);
      if (row.status !== 'draft')
        throw new ConflictException('Only a draft purchase order can be edited');
      if (input.lines) {
        await tx.delete(purchaseOrderLines).where(eq(purchaseOrderLines.purchaseOrderId, id));
        await this.writeLines(tx, id, input.lines);
      }
      await tx
        .update(purchaseOrders)
        .set({
          ...(input.supplierId ? { supplierId: input.supplierId } : {}),
          ...(input.expectedAt !== undefined ? { expectedAt: input.expectedAt } : {}),
          ...(input.note !== undefined ? { note: input.note } : {}),
          ...(input.lines ? { totalCost: total(input.lines) } : {}),
          updatedAt: new Date(),
        })
        .where(eq(purchaseOrders.id, id));
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'purchase_order.update',
          entity: 'purchase_order',
          entityId: id,
          after: { lines: input.lines?.length, expectedAt: input.expectedAt },
          ip: actor.ip,
        },
        tx,
      );
    });
    return this.get(market, id);
  }

  async send(market: MarketRecord, id: string, actor: Actor): Promise<PurchaseOrderView> {
    await this.transition(market, id, actor, 'send', (row) => {
      if (row.status !== 'draft')
        throw new ConflictException('Only a draft purchase order can be sent');
      return 'sent';
    });
    return this.get(market, id);
  }

  /** Allowed until something has been received. */
  async cancel(market: MarketRecord, id: string, actor: Actor): Promise<PurchaseOrderView> {
    await this.transition(market, id, actor, 'cancel', (row) => {
      if (row.status !== 'draft' && row.status !== 'sent') {
        throw new ConflictException(
          'A purchase order with receipts cannot be cancelled; close it short instead',
        );
      }
      return 'cancelled';
    });
    return this.get(market, id);
  }

  /** Closes a partly received order as complete, recording that the rest never came (STK-6). */
  async closeShort(
    market: MarketRecord,
    id: string,
    note: string,
    actor: Actor,
  ): Promise<PurchaseOrderView> {
    await this.transition(
      market,
      id,
      actor,
      'close_short',
      (row) => {
        if (row.status !== 'partly_received') {
          throw new ConflictException('Only a partly received purchase order can be closed short');
        }
        return 'received';
      },
      { closedShort: true, note },
    );
    return this.get(market, id);
  }

  private async transition(
    market: MarketRecord,
    id: string,
    actor: Actor,
    action: string,
    next: (row: PurchaseOrderRow) => PurchaseOrderStatus,
    extra: Partial<Pick<PurchaseOrderRow, 'closedShort' | 'note'>> = {},
  ): Promise<void> {
    const warehouse = await this.inventory.warehouseFor(market.code);
    await this.db.transaction(async (tx) => {
      const row = await this.lock(tx, warehouse.id, id);
      const status = next(row);
      await tx
        .update(purchaseOrders)
        .set({ status, ...extra, updatedAt: new Date() })
        .where(eq(purchaseOrders.id, id));
      await this.audit.record(
        {
          actorId: actor.id,
          action: `purchase_order.${action}`,
          entity: 'purchase_order',
          entityId: id,
          before: { status: row.status },
          after: { status },
          ip: actor.ip,
        },
        tx,
      );
    });
  }

  /** Locks an order of this warehouse for update; another market's order is simply not found. */
  async lock(tx: Tx, warehouseId: string, id: string): Promise<PurchaseOrderRow> {
    const [row] = await tx
      .select()
      .from(purchaseOrders)
      .where(and(eq(purchaseOrders.id, id), eq(purchaseOrders.warehouseId, warehouseId)))
      .for('update');
    if (!row) throw new NotFoundException('Purchase order not found');
    return row;
  }

  private async writeLines(
    tx: Tx,
    purchaseOrderId: string,
    lines: PurchaseOrderLineInput[],
  ): Promise<void> {
    await tx.insert(purchaseOrderLines).values(
      lines.map((l, position) => ({
        id: uuidv7(),
        purchaseOrderId,
        variantId: l.variantId,
        qtyOrdered: l.qtyOrdered,
        unitCost: l.unitCost,
        position,
      })),
    );
  }

  private async assertVariants(lines: PurchaseOrderLineInput[]): Promise<void> {
    const ids = [...new Set(lines.map((l) => l.variantId))];
    if (ids.length !== lines.length) throw new BadRequestException('Each SKU may appear once');
    const found = await this.db
      .select({ id: variants.id })
      .from(variants)
      .where(inArray(variants.id, ids));
    if (found.length !== ids.length) throw new NotFoundException('Unknown SKU on a line');
  }
}

function total(lines: PurchaseOrderLineInput[]): number {
  return lines.reduce((sum, l) => sum + l.qtyOrdered * l.unitCost, 0);
}

function supplierView(row: SupplierRow): SupplierView {
  return {
    id: row.id,
    name: row.name,
    contact: row.contact,
    taxId: row.taxId,
    currency: row.currency as SupplierView['currency'],
    active: row.active,
    createdAt: row.createdAt.toISOString(),
  };
}

function summary(
  row: PurchaseOrderRow,
  supplierName: string,
  lines: PurchaseOrderLineRow[],
): PurchaseOrderSummaryView {
  return {
    id: row.id,
    number: row.number,
    supplierId: row.supplierId,
    supplierName,
    status: row.status,
    currency: row.number.startsWith('PO-AE') ? 'AED' : 'INR',
    expectedAt: row.expectedAt,
    totalCost: row.totalCost,
    lineCount: lines.length,
    unitsOrdered: lines.reduce((s, l) => s + l.qtyOrdered, 0),
    unitsReceived: lines.reduce((s, l) => s + l.qtyReceived, 0),
    closedShort: row.closedShort,
    unitsShort:
      row.status === 'received'
        ? lines.reduce((s, l) => s + Math.max(l.qtyOrdered - l.qtyReceived, 0), 0)
        : 0,
    createdAt: row.createdAt.toISOString(),
  };
}

/** PO-IN-000001, PO-AE-000001: one Postgres sequence per market, created by migration 0023. */
export async function nextPurchaseOrderNumber(tx: Tx, market: MarketCode): Promise<string> {
  const seq = `po_number_${market.toLowerCase()}`;
  const result = await tx.execute<{ n: string }>(sql`select nextval(${seq}) as n`);
  const rows = (Array.isArray(result) ? result : result.rows) as { n: string | number }[];
  return `PO-${market}-${String(rows[0]!.n).padStart(6, '0')}`;
}
