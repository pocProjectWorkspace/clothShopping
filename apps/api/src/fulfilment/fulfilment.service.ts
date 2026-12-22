import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { ShipmentView } from '@kapda/catalog';
import { and, asc, eq } from 'drizzle-orm';

import { AuditService } from '../audit/audit.service';
import { COURIER_PROVIDERS } from '../courier/courier.provider';
import type { Booking, CourierProviders, TrackingEvent } from '../courier/courier.provider';
import { WebhookSignatureError } from '../common/webhook';
import type { WebhookRequest } from '../common/webhook';
import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import {
  markets,
  orders,
  refunds,
  returns,
  shipmentEvents,
  shipments,
  variants,
  webhookEvents,
} from '../db/schema';
import type { OrderRow, OrderStatus, RefundRow, ShipmentRow, ShipmentStatus } from '../db/schema';
import { DOCUMENT_STORAGE } from '../documents/document-storage';
import type { DocumentStorage } from '../documents/document-storage';
import { InventoryService } from '../inventory/inventory.service';
import type { MarketRecord } from '../market/market.types';
import { OrdersService } from '../orders/orders.service';
import { RefundsService } from '../refunds/refunds.service';
import type { OrderWithItems, Tx } from '../orders/orders.service';
import { toShipmentView } from './shipment-view';

export { toShipmentView } from './shipment-view';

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

export interface TrackingOutcome {
  received: true;
  duplicate: boolean;
  applied: boolean;
}

/** Scans that mean the parcel has left us; the first of them moves a packed order to shipped. */
const MOVING: readonly ShipmentStatus[] = ['picked_up', 'in_transit', 'out_for_delivery'];

/** What a scan does to the order, given where the order is now. */
export function orderStatusAfterScan(
  current: OrderStatus,
  scan: ShipmentStatus,
): OrderStatus | null {
  if (current === 'packed' && (MOVING.includes(scan) || scan === 'delivered')) return 'shipped';
  if (current === 'shipped' && scan === 'delivered') return 'delivered';
  if (current === 'shipped' && scan === 'rto') return 'rto';
  return null;
}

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
    private readonly inventory: InventoryService,
    private readonly refunds: RefundsService,
  ) {}

  private readonly log = new Logger(FulfilmentService.name);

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
      direction: 'forward',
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

  /**
   * A courier scan arrives. Verified, stored in webhook_events (so a replay is a no-op), appended
   * to shipment_events, then the shipment and the order move on. The first scan that shows the
   * parcel moving turns the order's reservations into sales (STK); delivery and an RTO return
   * close the loop. Packed orders whose first scan is already "delivered" go through shipped.
   */
  async track(providerName: string, request: WebhookRequest): Promise<TrackingOutcome> {
    const provider = this.couriers.byName(providerName);
    if (!provider) throw new NotFoundException('Unknown courier');
    let event: TrackingEvent;
    try {
      event = provider.parseTracking(request);
    } catch (err) {
      if (err instanceof WebhookSignatureError) throw new UnauthorizedException(err.message);
      throw err;
    }
    const stored = await this.db
      .insert(webhookEvents)
      .values({
        provider: `courier:${provider.name}`,
        eventId: event.eventId,
        payload: (event.raw as Record<string, unknown> | null) ?? {},
      })
      .onConflictDoNothing()
      .returning({ id: webhookEvents.id });
    if (stored.length === 0) return { received: true, duplicate: true, applied: false };

    const applied = await this.applyScan(event);
    await this.db
      .update(webhookEvents)
      .set({ processedAt: new Date() })
      .where(eq(webhookEvents.id, stored[0]!.id));
    return { received: true, duplicate: false, applied };
  }

  private async applyScan(event: TrackingEvent): Promise<boolean> {
    if (event.status === 'ignored') return false;
    const scan = event.status;
    const owed: Pick<RefundRow, 'id' | 'method'>[] = [];
    const applied = await this.db.transaction(async (tx) => {
      const [shipment] = await tx
        .select()
        .from(shipments)
        .where(eq(shipments.awb, event.awb))
        .for('update');
      if (!shipment) {
        this.log.warn({ msg: 'tracking scan for an unknown AWB', awb: event.awb });
        return false;
      }
      await tx.insert(shipmentEvents).values({
        shipmentId: shipment.id,
        status: scan,
        location: event.location,
        at: event.at,
        raw: event.raw,
      });
      await tx
        .update(shipments)
        .set({
          status: scan,
          shippedAt:
            shipment.shippedAt ?? (MOVING.includes(scan) || scan === 'delivered' ? event.at : null),
          deliveredAt: scan === 'delivered' ? event.at : shipment.deliveredAt,
          updatedAt: new Date(),
        })
        .where(eq(shipments.id, shipment.id));
      if (shipment.kind !== 'forward') {
        if (MOVING.includes(scan) || scan === 'delivered') {
          await tx
            .update(returns)
            .set({ status: 'picked_up', updatedAt: new Date() })
            .where(and(eq(returns.pickupShipmentId, shipment.id), eq(returns.status, 'approved')));
        }
        return true;
      }

      const order = await this.orders.findById(shipment.orderId, tx);
      if (!order) return true;
      let status = order.status;
      for (
        let next = orderStatusAfterScan(status, scan);
        next;
        next = orderStatusAfterScan(status, scan)
      ) {
        await this.orders.transition(
          order.id,
          { to: next, actorId: null, reason: `${shipment.courier} ${scan}` },
          tx,
        );
        if (next === 'shipped')
          await this.inventory.consume(tx, { orderId: order.id, actorId: null });
        if (next === 'rto') {
          // The parcel is coming back: a prepaid order is refunded without being asked (docs/03).
          const refund = await this.refunds.owe(tx, { order, amount: order.total, reason: 'rto' });
          if (refund.method === 'original') owed.push(refund);
          else await tx.delete(refunds).where(eq(refunds.id, refund.id));
        }
        status = next;
      }
      return true;
    });
    for (const refund of owed) await this.refunds.kick(refund);
    return applied;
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

  /** Books a reverse pickup from the shopper for a return and records it as a `return` shipment. */
  async bookReturnPickup(tx: Tx, order: OrderWithItems, returnId: string): Promise<ShipmentRow> {
    const skus = await this.skusFor(order);
    const booking = await this.couriers.for(order.market).book({
      direction: 'return',
      orderId: order.id,
      orderNumber: `${order.number}-R${returnId.slice(0, 8)}`,
      market: order.market,
      currency: order.currency.trim() as 'INR' | 'AED',
      codAmount: 0,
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
    const [shipment] = await tx
      .insert(shipments)
      .values({
        orderId: order.id,
        kind: 'return',
        courier: booking.courier,
        awb: booking.awb,
        labelKey,
        status: 'booked',
      })
      .returning();
    await tx
      .insert(shipmentEvents)
      .values({ shipmentId: shipment!.id, status: 'booked', raw: { courier: booking.courier } });
    return shipment!;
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
