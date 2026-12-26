import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { CourierHandoverView, HandoverParcelView } from '@kapda/catalog';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';

import { AuditService } from '../audit/audit.service';
import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { courierHandovers, orders, shipments } from '../db/schema';
import type { CourierHandoverRow } from '../db/schema';
import { uuidv7 } from '../db/uuid';
import { InventoryService } from '../inventory/inventory.service';
import type { MarketRecord } from '../market/market.types';
import type { Tx } from '../orders/orders.service';

export interface StaffActor {
  id: string;
  ip?: string;
}

/**
 * Courier handover (FUL-1, T5.7b). Packed parcels wait here until the courier collects them;
 * handing over writes one manifest per courier and stamps each parcel with it. The order stays
 * `packed`: the courier's first scan is what moves it to `shipped`.
 */
@Injectable()
export class HandoverService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    private readonly audit: AuditService,
    private readonly inventory: InventoryService,
  ) {}

  /** Forward parcels of this market's packed orders that have not gone out yet. */
  async pending(market: MarketRecord): Promise<HandoverParcelView[]> {
    const rows = await this.db
      .select({ shipment: shipments, order: orders })
      .from(shipments)
      .innerJoin(orders, eq(orders.id, shipments.orderId))
      .where(
        and(
          eq(orders.market, market.code),
          eq(orders.status, 'packed'),
          eq(shipments.kind, 'forward'),
          eq(shipments.status, 'booked'),
          isNull(shipments.handoverId),
        ),
      )
      .orderBy(asc(shipments.courier), asc(shipments.createdAt));
    return rows.map((r) => parcelView(r.shipment, r.order));
  }

  /** Hands the given parcels to their courier: one manifest, every parcel stamped, one audit row. */
  async handOver(
    market: MarketRecord,
    shipmentIds: readonly string[],
    actor: StaffActor,
  ): Promise<CourierHandoverView> {
    const warehouse = await this.inventory.warehouseFor(market.code);
    const ids = [...new Set(shipmentIds)];
    const row = await this.db.transaction(async (tx) => {
      const rows = await tx
        .select({ shipment: shipments, order: orders })
        .from(shipments)
        .innerJoin(orders, eq(orders.id, shipments.orderId))
        .where(
          and(
            inArray(shipments.id, ids),
            eq(orders.market, market.code),
            eq(orders.status, 'packed'),
            eq(shipments.kind, 'forward'),
            eq(shipments.status, 'booked'),
            isNull(shipments.handoverId),
          ),
        )
        .for('update', { of: shipments });
      if (rows.length !== ids.length) {
        throw new ConflictException({
          message: 'Some parcels are not packed and waiting for the courier',
          reason: 'not_awaiting_handover',
        });
      }
      const couriers = new Set(rows.map((r) => r.shipment.courier));
      if (couriers.size !== 1) {
        throw new BadRequestException({
          message: 'One manifest covers one courier',
          reason: 'mixed_couriers',
        });
      }
      const [handover] = await tx
        .insert(courierHandovers)
        .values({
          id: uuidv7(),
          warehouseId: warehouse.id,
          courier: rows[0]!.shipment.courier,
          parcelCount: rows.length,
          handedBy: actor.id,
        })
        .returning();
      await tx
        .update(shipments)
        .set({ handoverId: handover!.id, updatedAt: new Date() })
        .where(inArray(shipments.id, ids));
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'shipment.handover',
          entity: 'courier_handover',
          entityId: handover!.id,
          after: { courier: handover!.courier, awbs: rows.map((r) => r.shipment.awb) },
          ip: actor.ip,
        },
        tx,
      );
      return handover!;
    });
    return this.view(market, row.id);
  }

  /** The manifest with its parcels, for printing. */
  async view(
    market: MarketRecord,
    id: string,
    tx: Tx | Db = this.db,
  ): Promise<CourierHandoverView> {
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new NotFoundException('Handover not found');
    const warehouse = await this.inventory.warehouseFor(market.code);
    const [row] = await tx
      .select()
      .from(courierHandovers)
      .where(and(eq(courierHandovers.id, id), eq(courierHandovers.warehouseId, warehouse.id)))
      .limit(1);
    if (!row) throw new NotFoundException('Handover not found');
    const parcels = await tx
      .select({ shipment: shipments, order: orders })
      .from(shipments)
      .innerJoin(orders, eq(orders.id, shipments.orderId))
      .where(eq(shipments.handoverId, row.id))
      .orderBy(asc(shipments.createdAt));
    return handoverView(
      row,
      parcels.map((p) => parcelView(p.shipment, p.order)),
    );
  }
}

function parcelView(
  shipment: typeof shipments.$inferSelect,
  order: typeof orders.$inferSelect,
): HandoverParcelView {
  return {
    shipmentId: shipment.id,
    orderId: order.id,
    number: order.number,
    courier: shipment.courier,
    awb: shipment.awb,
    paymentMethod: order.paymentMethod,
    codAmount: order.paymentMethod === 'cod' ? order.total : 0,
    currency: order.currency.trim(),
    packedAt: shipment.createdAt.toISOString(),
  };
}

function handoverView(row: CourierHandoverRow, parcels: HandoverParcelView[]): CourierHandoverView {
  return {
    id: row.id,
    courier: row.courier,
    parcelCount: row.parcelCount,
    handedAt: row.handedAt.toISOString(),
    handedBy: row.handedBy,
    parcels,
  };
}
