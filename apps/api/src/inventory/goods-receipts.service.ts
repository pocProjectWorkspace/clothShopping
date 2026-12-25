import { BadRequestException, ConflictException, Inject, Injectable } from '@nestjs/common';
import type { GoodsReceiptView } from '@kapda/catalog';
import { and, desc, eq, inArray } from 'drizzle-orm';

import { AuditService } from '../audit/audit.service';
import { CatalogueEvents } from '../catalogue/catalogue.events';
import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import {
  goodsReceiptLines,
  goodsReceipts,
  purchaseOrderLines,
  purchaseOrders,
  variants,
} from '../db/schema';
import type { GoodsReceiptRow } from '../db/schema';
import { uuidv7 } from '../db/uuid';
import type { MarketRecord } from '../market/market.types';
import { InventoryService } from './inventory.service';
import { PurchasingService } from './purchasing.service';
import type { Actor } from './stock-adjustments.service';

/** A line as scanned or typed: by PO line, barcode or SKU. */
export interface ReceiptLineInput {
  poLineId?: string | undefined;
  barcode?: string | undefined;
  sku?: string | undefined;
  qty: number;
}

/**
 * Goods receipts against a purchase order (STK-6, STK-11). Every unit goes through
 * InventoryService.receive at the PO line's unit cost, so the weighted average cost moves.
 * Receiving more than ordered is accepted and shows as received above ordered.
 */
@Injectable()
export class GoodsReceiptsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    private readonly inventory: InventoryService,
    private readonly purchasing: PurchasingService,
    private readonly audit: AuditService,
    private readonly events: CatalogueEvents,
  ) {}

  async receive(
    market: MarketRecord,
    purchaseOrderId: string,
    input: { lines: ReceiptLineInput[]; note?: string | undefined },
    actor: Actor,
  ): Promise<GoodsReceiptView> {
    const warehouse = await this.inventory.warehouseFor(market.code);
    const id = uuidv7();
    const touched = new Set<string>();
    await this.db.transaction(async (tx) => {
      const order = await this.purchasing.lock(tx, warehouse.id, purchaseOrderId);
      if (order.status !== 'sent' && order.status !== 'partly_received') {
        throw new ConflictException(
          'Only a sent or partly received purchase order takes deliveries',
        );
      }
      const poLines = await tx
        .select({
          line: purchaseOrderLines,
          sku: variants.sku,
          barcode: variants.barcode,
          productId: variants.productId,
        })
        .from(purchaseOrderLines)
        .innerJoin(variants, eq(variants.id, purchaseOrderLines.variantId))
        .where(eq(purchaseOrderLines.purchaseOrderId, purchaseOrderId))
        .for('update', { of: purchaseOrderLines });

      // Several scans of one SKU add up to one receipt line.
      const qtyByLine = new Map<string, number>();
      for (const entry of input.lines) {
        const match = poLines.find(
          (p) =>
            (entry.poLineId && p.line.id === entry.poLineId) ||
            (entry.barcode && p.barcode === entry.barcode) ||
            (entry.sku && p.sku === entry.sku),
        );
        if (!match) {
          throw new BadRequestException({
            message: 'That barcode or SKU is not on this purchase order',
            reason: 'not_on_order',
            line: entry,
          });
        }
        qtyByLine.set(match.line.id, (qtyByLine.get(match.line.id) ?? 0) + entry.qty);
      }

      await tx.insert(goodsReceipts).values({
        id,
        purchaseOrderId,
        receivedBy: actor.id,
        note: input.note ?? null,
      });
      await tx
        .insert(goodsReceiptLines)
        .values([...qtyByLine].map(([poLineId, qty]) => ({ receiptId: id, poLineId, qty })));

      for (const [poLineId, qty] of qtyByLine) {
        const p = poLines.find((x) => x.line.id === poLineId)!;
        await this.inventory.receive(tx, {
          warehouseId: warehouse.id,
          variantId: p.line.variantId,
          qty,
          unitCost: p.line.unitCost,
          actorId: actor.id,
          refType: 'goods_receipt',
          refId: id,
        });
        await tx
          .update(purchaseOrderLines)
          .set({ qtyReceived: p.line.qtyReceived + qty })
          .where(eq(purchaseOrderLines.id, poLineId));
        p.line.qtyReceived += qty;
        touched.add(p.productId);
      }

      const complete = poLines.every((p) => p.line.qtyReceived >= p.line.qtyOrdered);
      await tx
        .update(purchaseOrders)
        .set({ status: complete ? 'received' : 'partly_received', updatedAt: new Date() })
        .where(eq(purchaseOrders.id, purchaseOrderId));
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'purchase_order.receive',
          entity: 'purchase_order',
          entityId: purchaseOrderId,
          after: {
            receiptId: id,
            units: [...qtyByLine.values()].reduce((s, q) => s + q, 0),
            status: complete ? 'received' : 'partly_received',
          },
          ip: actor.ip,
        },
        tx,
      );
    });
    await Promise.all([...touched].map((productId) => this.events.productChanged(productId)));
    return (await this.list(market, purchaseOrderId)).items.find((r) => r.id === id)!;
  }

  async list(
    market: MarketRecord,
    purchaseOrderId: string,
  ): Promise<{ items: GoodsReceiptView[] }> {
    // Confirms the order belongs to this market's warehouse (404 otherwise).
    await this.purchasing.get(market, purchaseOrderId);
    const rows = await this.db
      .select()
      .from(goodsReceipts)
      .where(eq(goodsReceipts.purchaseOrderId, purchaseOrderId))
      .orderBy(desc(goodsReceipts.receivedAt), desc(goodsReceipts.id));
    if (rows.length === 0) return { items: [] };
    const lines = await this.db
      .select({
        receiptId: goodsReceiptLines.receiptId,
        poLineId: goodsReceiptLines.poLineId,
        qty: goodsReceiptLines.qty,
        variantId: purchaseOrderLines.variantId,
        sku: variants.sku,
      })
      .from(goodsReceiptLines)
      .innerJoin(purchaseOrderLines, eq(purchaseOrderLines.id, goodsReceiptLines.poLineId))
      .innerJoin(variants, eq(variants.id, purchaseOrderLines.variantId))
      .where(
        and(
          inArray(
            goodsReceiptLines.receiptId,
            rows.map((r) => r.id),
          ),
        ),
      );
    return {
      items: rows.map((r) =>
        toView(
          r,
          lines.filter((l) => l.receiptId === r.id),
        ),
      ),
    };
  }
}

function toView(
  row: GoodsReceiptRow,
  lines: { poLineId: string; variantId: string; sku: string; qty: number }[],
): GoodsReceiptView {
  return {
    id: row.id,
    purchaseOrderId: row.purchaseOrderId,
    receivedBy: row.receivedBy,
    receivedAt: row.receivedAt.toISOString(),
    note: row.note,
    lines: lines.map((l) => ({
      poLineId: l.poLineId,
      variantId: l.variantId,
      sku: l.sku,
      qty: l.qty,
    })),
  };
}
