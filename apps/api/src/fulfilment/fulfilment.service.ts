import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { ShipmentView } from '@kapda/catalog';
import { and, asc, eq } from 'drizzle-orm';

import { AuditService } from '../audit/audit.service';
import { COURIER_PROVIDERS } from '../courier/courier.provider';
import type { Booking, CourierProviders } from '../courier/courier.provider';
import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { markets, orders, shipmentEvents, shipments, variants } from '../db/schema';
import type { OrderRow, ShipmentRow } from '../db/schema';
import { DOCUMENT_STORAGE } from '../documents/document-storage';
import type { DocumentStorage } from '../documents/document-storage';
import type { MarketRecord } from '../market/market.types';
import { OrdersService } from '../orders/orders.service';
import type { OrderWithItems } from '../orders/orders.service';

export interface StaffActor {
  id: string;
  ip?: string | undefined;
}

export interface QueueEntry {
  id: string;
  number: string;
  placedAt: string;
  promisedBy: string;
  paymentMethod: 'cod' | 'online';
  itemCount: number;
  total: number;
  currency: string;
}

const DEFAULT_ITEM_WEIGHT_G = 350;

/** Day `days` after `from`, as YYYY-MM-DD in UTC. */
function promisedDate(from: Date, days: number): string {
  return new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate() + days))
    .toISOString()
    .slice(0, 10);
}

/**
 * Warehouse work on orders (FUL-1). `pack` books the courier, keeps the label and moves the
 * order from placed to packed in one transaction, with an audit row; tracking webhooks move it
 * on from there (T4.1b).
 */
@Injectable()
export class FulfilmentService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    @Inject(COURIER_PROVIDERS) private readonly couriers: CourierProviders,
    @Inject(DOCUMENT_STORAGE) private readonly storage: DocumentStorage,
    private readonly orders: OrdersService,
    private readonly audit: AuditService,
  ) {}

  /** Orders waiting to be packed in this market, oldest promised date first. */
  async queue(market: MarketRecord): Promise<QueueEntry[]> {
    const rows = await this.db
      .select()
      .from(orders)
      .where(and(eq(orders.market, market.code), eq(orders.status, 'placed')))
      .orderBy(asc(orders.placedAt));
    const out: QueueEntry[] = [];
    for (const row of rows) {
      const full = await this.orders.findWithItems(row.id);
      out.push({
        id: row.id,
        number: row.number,
        placedAt: (row.placedAt ?? row.createdAt).toISOString(),
        promisedBy: promisedDate(row.placedAt ?? row.createdAt, market.deliveryDaysMax),
        paymentMethod: row.paymentMethod,
        itemCount: full?.items.reduce((n, i) => n + i.quantity, 0) ?? 0,
        total: row.total,
        currency: row.currency.trim(),
      });
    }
    return out;
  }

  async pack(orderId: string, actor: StaffActor): Promise<ShipmentView> {
    if (!/^[0-9a-f-]{36}$/.test(orderId)) throw new NotFoundException('Order not found');
    const order = await this.orders.findWithItems(orderId);
    if (!order) throw new NotFoundException('Order not found');
    if (order.status !== 'placed') {
      throw new ConflictException(`An order in ${order.status} cannot be packed`);
    }
    const [marketRow] = await this.db
      .select()
      .from(markets)
      .where(eq(markets.code, order.market))
      .limit(1);
    const skus = await this.skusFor(order);
    const booking = await this.couriers.for(order.market).book({
      orderId: order.id,
      orderNumber: order.number,
      market: order.market,
      currency: order.currency.trim() as 'INR' | 'AED',
      codAmount: order.paymentMethod === 'cod' ? order.total : 0,
      shipTo: order.addressSnapshot,
      items: order.items.map((i) => ({
        title: i.titleSnapshot,
        sku: skus.get(i.variantId) ?? i.variantId,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
      })),
      weightGrams: order.items.reduce((g, i) => g + i.quantity * DEFAULT_ITEM_WEIGHT_G, 0),
    });
    const labelKey = await this.storeLabel(order, booking);
    const promisedBy = promisedDate(
      order.placedAt ?? order.createdAt,
      booking.etaDays ?? marketRow!.deliveryDaysMax,
    );

    const row = await this.db.transaction(async (tx) => {
      const [shipment] = await tx
        .insert(shipments)
        .values({
          orderId: order.id,
          kind: 'forward',
          courier: booking.courier,
          awb: booking.awb,
          labelKey,
          status: 'booked',
          promisedBy,
        })
        .returning();
      await tx
        .insert(shipmentEvents)
        .values({ shipmentId: shipment!.id, status: 'booked', raw: { courier: booking.courier } });
      await this.orders.transition(
        order.id,
        { to: 'packed', actorId: actor.id, reason: `booked ${booking.courier} ${booking.awb}` },
        tx,
      );
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'order.pack',
          entity: 'order',
          entityId: order.id,
          before: { status: order.status },
          after: { status: 'packed', shipmentId: shipment!.id, awb: booking.awb },
          ip: actor.ip,
        },
        tx,
      );
      return shipment!;
    });
    return toShipmentView(row);
  }

  async label(orderId: string): Promise<{ shipment: ShipmentRow; body: Buffer }> {
    const shipment = await this.forwardShipment(orderId);
    if (!shipment?.labelKey) throw new NotFoundException('No label for this order');
    const stored = await this.storage.get(shipment.labelKey);
    if (!stored) throw new NotFoundException('Label file not found');
    return { shipment, body: stored.body };
  }

  async forwardShipment(orderId: string): Promise<ShipmentRow | null> {
    if (!/^[0-9a-f-]{36}$/.test(orderId)) return null;
    const [row] = await this.db
      .select()
      .from(shipments)
      .where(and(eq(shipments.orderId, orderId), eq(shipments.kind, 'forward')))
      .limit(1);
    return row ?? null;
  }

  private async skusFor(order: OrderWithItems): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    for (const item of order.items) {
      const [v] = await this.db
        .select({ sku: variants.sku })
        .from(variants)
        .where(eq(variants.id, item.variantId))
        .limit(1);
      if (v) out.set(item.variantId, v.sku);
    }
    return out;
  }

  private async storeLabel(order: OrderRow, booking: Booking): Promise<string | null> {
    if (!booking.label) return null;
    let pdf: Buffer;
    if ('pdf' in booking.label) pdf = booking.label.pdf;
    else {
      const res = await fetch(booking.label.url);
      if (!res.ok) return null;
      pdf = Buffer.from(await res.arrayBuffer());
    }
    const key = `labels/${order.market}/${booking.awb.replace(/[^A-Za-z0-9_-]/g, '_')}.pdf`;
    await this.storage.put(key, pdf, 'application/pdf');
    return key;
  }
}

export function toShipmentView(row: ShipmentRow): ShipmentView {
  return {
    id: row.id,
    kind: row.kind,
    courier: row.courier,
    awb: row.awb,
    status: row.status,
    promisedBy: row.promisedBy,
    shippedAt: row.shippedAt?.toISOString() ?? null,
    deliveredAt: row.deliveredAt?.toISOString() ?? null,
  };
}
