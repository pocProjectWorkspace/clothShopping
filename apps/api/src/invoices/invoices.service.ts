import { ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { InvoiceView } from '@kapda/catalog';
import { and, desc, eq, sql } from 'drizzle-orm';

import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { isUniqueViolation } from '../db/errors';
import { invoiceCounters, invoices, markets } from '../db/schema';
import type { InvoiceRow, InvoiceTotals } from '../db/schema';
import { DOCUMENT_STORAGE } from '../documents/document-storage';
import type { DocumentStorage } from '../documents/document-storage';
import { toMarketRecord } from '../market/market.types';
import { OrdersService } from '../orders/orders.service';
import type { OrderWithItems, Tx } from '../orders/orders.service';
import {
  creditNoteCounterLabel,
  financialYearLabel,
  formatCreditNoteNumber,
  formatInvoiceNumber,
} from './invoice-number';
import { renderInvoicePdf } from './invoice-pdf';
import type { InvoiceLine } from './invoice-pdf';

const STORE_NAME = 'kapda';

/**
 * Tax invoices (INVC-1): one per order once it is placed, numbered without gaps per market and
 * financial year, rendered to PDF and kept in private storage. Credit notes follow in T4.3.
 */
@Injectable()
export class InvoicesService {
  private readonly log = new Logger(InvoicesService.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    @Inject(DOCUMENT_STORAGE) private readonly storage: DocumentStorage,
    private readonly orders: OrdersService,
  ) {}

  /** Issues the order's invoice, or returns the one already issued. 409 while the order is unpaid. */
  async issueForOrder(orderId: string): Promise<InvoiceRow> {
    const existing = await this.findForOrder(orderId);
    if (existing) return existing;
    const order = await this.orders.findWithItems(orderId);
    if (!order) throw new NotFoundException('Order not found');
    if (order.status === 'pending_payment' || order.status === 'cancelled') {
      throw new ConflictException('An invoice is issued once the order is placed');
    }
    const [marketRow] = await this.db
      .select()
      .from(markets)
      .where(eq(markets.code, order.market))
      .limit(1);
    const market = toMarketRecord(marketRow!);
    const issuedAt = new Date();
    const fyLabel = financialYearLabel(order.placedAt ?? issuedAt, market.fyStartMonth);
    const totals: InvoiceTotals = {
      currency: market.currency,
      subtotal: order.totalMrp - order.productDiscount,
      couponDiscount: order.couponDiscount,
      deliveryFee: order.deliveryFee,
      taxTotal: order.taxTotal,
      total: order.total,
    };

    try {
      return await this.db.transaction(async (tx) => {
        // One statement takes the next number; the row lock serialises concurrent issuers.
        const [counter] = await tx
          .insert(invoiceCounters)
          .values({ market: market.code, fyLabel, next: 2 })
          .onConflictDoUpdate({
            target: [invoiceCounters.market, invoiceCounters.fyLabel],
            set: { next: sql`${invoiceCounters.next} + 1` },
          })
          .returning({ next: invoiceCounters.next });
        const number = formatInvoiceNumber(market.code, fyLabel, counter!.next - 1);
        const pdf = await renderInvoicePdf({
          number,
          kind: 'invoice',
          issuedAt,
          market: market.code,
          currency: market.currency,
          storeName: STORE_NAME,
          storeTaxId: market.storeTaxId,
          taxName: market.taxKind === 'gst' ? 'GST' : 'VAT',
          orderNumber: order.number,
          placedAt: order.placedAt ?? order.createdAt,
          paymentMethod: order.paymentMethod,
          billTo: billTo(order),
          lines: order.items.map((i) => ({
            title: i.titleSnapshot,
            size: i.size,
            colour: i.colour,
            quantity: i.quantity,
            unitPrice: i.unitPrice,
            taxRateBp: i.taxRateBp,
            taxAmount: i.taxAmount,
          })),
          totals,
        });
        const pdfKey = `invoices/${market.code}/${fyLabel}/${number.replaceAll('/', '-')}.pdf`;
        await this.storage.put(pdfKey, pdf, 'application/pdf');
        const [row] = await tx
          .insert(invoices)
          .values({ orderId: order.id, kind: 'invoice', number, totals, pdfKey, issuedAt })
          .returning();
        return row!;
      });
    } catch (err) {
      // Two issuers raced; the first one's invoice stands and its number was the one consumed.
      if (isUniqueViolation(err)) {
        const won = await this.findForOrder(orderId);
        if (won) return won;
      }
      throw err;
    }
  }

  /** Issues in the background after an order is placed; a failure is logged and retried on first view. */
  issueLater(orderId: string): void {
    this.issueForOrder(orderId).catch((err: unknown) =>
      this.log.error({ err, orderId }, 'Invoice could not be issued'),
    );
  }

  /**
   * A credit note for returned units (INVC-1), numbered in its own gapless series. Runs inside
   * the caller's transaction so it lands with the return's settlement or not at all.
   */
  async issueCreditNote(
    tx: Tx,
    input: {
      order: OrderWithItems;
      returnId: string;
      lines: InvoiceLine[];
      totals: Omit<InvoiceTotals, 'currency'>;
    },
  ): Promise<InvoiceRow> {
    const { order } = input;
    const [marketRow] = await tx
      .select()
      .from(markets)
      .where(eq(markets.code, order.market))
      .limit(1);
    const market = toMarketRecord(marketRow!);
    const issuedAt = new Date();
    const fyLabel = financialYearLabel(issuedAt, market.fyStartMonth);
    const counterLabel = creditNoteCounterLabel(fyLabel);
    const [counter] = await tx
      .insert(invoiceCounters)
      .values({ market: market.code, fyLabel: counterLabel, next: 2 })
      .onConflictDoUpdate({
        target: [invoiceCounters.market, invoiceCounters.fyLabel],
        set: { next: sql`${invoiceCounters.next} + 1` },
      })
      .returning({ next: invoiceCounters.next });
    const number = formatCreditNoteNumber(market.code, fyLabel, counter!.next - 1);
    const totals: InvoiceTotals = { currency: market.currency, ...input.totals };
    const pdf = await renderInvoicePdf({
      number,
      kind: 'credit_note',
      issuedAt,
      market: market.code,
      currency: market.currency,
      storeName: STORE_NAME,
      storeTaxId: market.storeTaxId,
      taxName: market.taxKind === 'gst' ? 'GST' : 'VAT',
      orderNumber: order.number,
      placedAt: order.placedAt ?? order.createdAt,
      paymentMethod: order.paymentMethod,
      billTo: billTo(order),
      lines: input.lines,
      totals,
    });
    const pdfKey = `invoices/${market.code}/${fyLabel}/${number.replaceAll('/', '-')}.pdf`;
    await this.storage.put(pdfKey, pdf, 'application/pdf');
    const [row] = await tx
      .insert(invoices)
      .values({
        orderId: order.id,
        returnId: input.returnId,
        kind: 'credit_note',
        number,
        totals,
        pdfKey,
        issuedAt,
      })
      .returning();
    return row!;
  }

  /** The shopper's credit notes on an order, newest first. */
  async creditNotesForUser(orderId: string, userId: string): Promise<InvoiceView[]> {
    const order = await this.orderForUser(orderId, userId);
    const rows = await this.db
      .select()
      .from(invoices)
      .where(and(eq(invoices.orderId, order.id), eq(invoices.kind, 'credit_note')))
      .orderBy(desc(invoices.issuedAt));
    return rows.map(toView);
  }

  async creditNotePdfForUser(
    orderId: string,
    noteId: string,
    userId: string,
  ): Promise<{ row: InvoiceRow; body: Buffer }> {
    const order = await this.orderForUser(orderId, userId);
    if (!/^[0-9a-f-]{36}$/.test(noteId)) throw new NotFoundException('Credit note not found');
    const [row] = await this.db
      .select()
      .from(invoices)
      .where(
        and(
          eq(invoices.id, noteId),
          eq(invoices.orderId, order.id),
          eq(invoices.kind, 'credit_note'),
        ),
      )
      .limit(1);
    if (!row) throw new NotFoundException('Credit note not found');
    const stored = await this.storage.get(row.pdfKey);
    if (!stored) throw new NotFoundException('Credit note file not found');
    return { row, body: stored.body };
  }

  async findForOrder(orderId: string): Promise<InvoiceRow | null> {
    const [row] = await this.db
      .select()
      .from(invoices)
      .where(and(eq(invoices.orderId, orderId), eq(invoices.kind, 'invoice')))
      .limit(1);
    return row ?? null;
  }

  /** The shopper's view of their order's invoice, issuing it if a background attempt failed. */
  async viewForUser(orderId: string, userId: string): Promise<InvoiceView> {
    const order = await this.orderForUser(orderId, userId);
    const row = (await this.findForOrder(order.id)) ?? (await this.issueForOrder(order.id));
    return toView(row);
  }

  async pdfForUser(orderId: string, userId: string): Promise<{ row: InvoiceRow; body: Buffer }> {
    const order = await this.orderForUser(orderId, userId);
    const row = (await this.findForOrder(order.id)) ?? (await this.issueForOrder(order.id));
    const stored = await this.storage.get(row.pdfKey);
    if (!stored) throw new NotFoundException('Invoice file not found');
    return { row, body: stored.body };
  }

  /** Staff in the order's market print the invoice for the parcel (FUL-1). */
  async pdfForMarket(
    marketCode: string,
    orderId: string,
  ): Promise<{ row: InvoiceRow; body: Buffer }> {
    if (!/^[0-9a-f-]{36}$/.test(orderId)) throw new NotFoundException('Order not found');
    const order = await this.orders.findWithItems(orderId);
    if (!order || order.market.trim() !== marketCode)
      throw new NotFoundException('Order not found');
    const row = (await this.findForOrder(order.id)) ?? (await this.issueForOrder(order.id));
    const stored = await this.storage.get(row.pdfKey);
    if (!stored) throw new NotFoundException('Invoice file not found');
    return { row, body: stored.body };
  }

  private async orderForUser(orderId: string, userId: string): Promise<OrderWithItems> {
    if (!/^[0-9a-f-]{36}$/.test(orderId)) throw new NotFoundException('Order not found');
    const order = await this.orders.findForUser(orderId, userId);
    if (!order) throw new NotFoundException('Order not found');
    return order;
  }
}

function billTo(order: OrderWithItems): { name: string; lines: string[] } {
  const a = order.addressSnapshot;
  const lines = [a.line1, a.line2, a.landmark, a.area].filter(
    (s): s is string => typeof s === 'string' && s.trim().length > 0,
  );
  lines.push([`${a.city}, ${a.region}`, a.postalCode].filter(Boolean).join(' '));
  return { name: a.name, lines };
}

export function toView(row: InvoiceRow): InvoiceView {
  return {
    id: row.id,
    number: row.number,
    kind: row.kind,
    issuedAt: row.issuedAt.toISOString(),
    totals: row.totals,
    pdfPath: `/v1/orders/${row.orderId}/invoice.pdf`,
  };
}
