import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { ReturnView } from '@kapda/catalog';
import { and, desc, eq, inArray } from 'drizzle-orm';

import { AuditService } from '../audit/audit.service';
import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { returnItems, returns, shipments, variants } from '../db/schema';
import type { ShipmentRow } from '../db/schema';
import { uuidv7 } from '../db/uuid';
import { DOCUMENT_STORAGE } from '../documents/document-storage';
import type { DocumentStorage } from '../documents/document-storage';
import { InventoryService } from '../inventory/inventory.service';
import type { MarketRecord } from '../market/market.types';
import { UPLOAD_CONTENT_TYPES, matchesImageType } from '../media/media-keys';
import { OrdersService } from '../orders/orders.service';
import type { OrderWithItems } from '../orders/orders.service';
import type { RequestReturnBody } from './dto/request-return.body';
import { MAX_RETURN_PHOTO_BYTES, remainingQuantities, returnableUntil } from './return-rules';
import type { ReturnWithItems } from './return-rules';
import { toReturnView } from './return-view';

/** What the order view needs to say about returns: the open ones and whether another may start. */
export interface ReturnSummary {
  returns: ReturnView[];
  canReturn: boolean;
  returnableUntil: string | null;
}

/**
 * Returns and exchanges (ORD-2). The shopper asks within the market's window after delivery;
 * support approves and books the reverse pickup (T4.3b); the warehouse receives and the money or
 * the replacement follows (T4.3c).
 */
@Injectable()
export class ReturnsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    @Inject(DOCUMENT_STORAGE) private readonly storage: DocumentStorage,
    private readonly orders: OrdersService,
    private readonly inventory: InventoryService,
    private readonly audit: AuditService,
  ) {}

  /** Keeps a shopper's photo in private storage under a key that names them, for the request. */
  async storePhoto(
    userId: string,
    market: MarketRecord,
    contentType: string,
    body: Buffer,
  ): Promise<{ key: string }> {
    const ext = UPLOAD_CONTENT_TYPES[contentType];
    if (!ext) throw problem('photo_type', 'Upload a JPEG, PNG or WebP image');
    if (body.length === 0) throw problem('photo_empty', 'The photo is empty');
    if (body.length > MAX_RETURN_PHOTO_BYTES) {
      throw problem('photo_too_large', 'Photos must be 5 MB or smaller');
    }
    if (!matchesImageType(contentType, body)) {
      throw problem('photo_type', 'The file is not the image type it claims to be');
    }
    const key = `${photoPrefix(market.code, userId)}${uuidv7()}.${ext}`;
    await this.storage.put(key, body, contentType);
    return { key };
  }

  async request(
    userId: string,
    market: MarketRecord,
    orderId: string,
    body: RequestReturnBody,
  ): Promise<ReturnView> {
    if (!/^[0-9a-f-]{36}$/.test(orderId)) throw new NotFoundException('Order not found');
    const order = await this.orders.findForUser(orderId, userId);
    // The window, photo keys and stock checks all come from the order's own market, never the
    // caller's header; an order from another market is not visible here at all.
    if (!order || order.market !== market.code) throw new NotFoundException('Order not found');
    return this.create(order, market, body, { actorId: userId, photoOwner: userId });
  }

  /**
   * Support raises a return for a shopper who called (ADM-2): the same window, quantity and
   * replacement checks, no photos, the staff member as the actor, and an audit row.
   */
  async requestForStaff(
    market: MarketRecord,
    orderId: string,
    body: RequestReturnBody,
    actor: { id: string; ip?: string | undefined },
  ): Promise<ReturnView> {
    if (!/^[0-9a-f-]{36}$/.test(orderId)) throw new NotFoundException('Order not found');
    const order = await this.orders.findWithItems(orderId);
    if (!order || order.market.trim() !== market.code) {
      throw new NotFoundException('Order not found');
    }
    if (body.photos.length > 0) throw problem('photo_invalid', 'Staff requests carry no photos');
    const view = await this.create(order, market, body, {
      actorId: actor.id,
      photoOwner: null,
      reasonSuffix: ' by support',
    });
    await this.audit.record({
      actorId: actor.id,
      action: 'return.request',
      entity: 'return',
      entityId: view.id,
      after: { orderId: order.id, kind: body.kind, reason: body.reason, items: body.items },
      ip: actor.ip,
    });
    return view;
  }

  private async create(
    order: OrderWithItems,
    market: MarketRecord,
    body: RequestReturnBody,
    who: { actorId: string; photoOwner: string | null; reasonSuffix?: string },
  ): Promise<ReturnView> {
    if (order.status !== 'delivered' && order.status !== 'return_requested') {
      throw new ConflictException('Only a delivered order can be returned');
    }
    const parcel = await this.forwardShipment(order.id);
    const deliveredAt = parcel?.deliveredAt ?? null;
    if (!deliveredAt) throw new ConflictException('Only a delivered order can be returned');
    if (new Date() > returnableUntil(deliveredAt, market.returnWindowDays)) {
      throw problem('return_window_closed', 'The return window for this order has closed');
    }
    const prefix = who.photoOwner ? photoPrefix(market.code, who.photoOwner) : null;
    if (body.photos.some((k) => prefix === null || !k.startsWith(prefix))) {
      throw problem('photo_invalid', 'One of the photos was not uploaded for this order');
    }

    const existing = await this.returnsFor([order.id]);
    const left = remainingQuantities(order.items, existing.get(order.id) ?? []);
    const seen = new Set<string>();
    for (const line of body.items) {
      if (seen.has(line.orderItemId)) throw problem('items_invalid', 'An item is listed twice');
      seen.add(line.orderItemId);
      const remaining = left.get(line.orderItemId);
      if (remaining === undefined) throw problem('items_invalid', 'That item is not in this order');
      if (remaining < line.quantity) {
        throw problem('nothing_to_return', 'Those units have already been returned', {
          orderItemId: line.orderItemId,
          remaining,
        });
      }
    }
    if (body.kind === 'exchange') await this.checkReplacements(order, body, market);
    else if (body.items.some((i) => i.replacementVariantId)) {
      throw problem('items_invalid', 'A return does not take replacements');
    }

    const row = await this.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(returns)
        .values({
          orderId: order.id,
          kind: body.kind,
          reason: body.reason,
          note: body.note ?? null,
          photos: body.photos,
          status: 'requested',
        })
        .returning();
      await tx.insert(returnItems).values(
        body.items.map((i) => ({
          returnId: created!.id,
          orderItemId: i.orderItemId,
          quantity: i.quantity,
          replacementVariantId: i.replacementVariantId ?? null,
        })),
      );
      if (order.status === 'delivered') {
        await this.orders.transition(
          order.id,
          {
            to: 'return_requested',
            actorId: who.actorId,
            reason: `${body.kind} requested${who.reasonSuffix ?? ''}`,
          },
          tx,
        );
      }
      return created!;
    });
    const items = await this.db.select().from(returnItems).where(eq(returnItems.returnId, row.id));
    return toReturnView({ ...row, items }, null);
  }

  /** The order view's return facts, for one or many orders at once. */
  async summarise(
    order: OrderWithItems,
    market: MarketRecord,
    parcel: ShipmentRow | null,
    existing: ReturnWithItems[],
    pickups: Map<string, ShipmentRow>,
  ): Promise<ReturnSummary> {
    const deliveredAt = parcel?.deliveredAt ?? null;
    const until =
      deliveredAt && order.market === market.code
        ? returnableUntil(deliveredAt, market.returnWindowDays)
        : null;
    const left = remainingQuantities(order.items, existing);
    const anyLeft = [...left.values()].some((n) => n > 0);
    const open = order.status === 'delivered' || order.status === 'return_requested';
    return {
      returns: existing.map((r) =>
        toReturnView(r, r.pickupShipmentId ? (pickups.get(r.pickupShipmentId) ?? null) : null),
      ),
      canReturn: open && until !== null && new Date() <= until && anyLeft,
      returnableUntil: until?.toISOString() ?? null,
    };
  }

  async returnsFor(orderIds: string[]): Promise<Map<string, ReturnWithItems[]>> {
    const out = new Map<string, ReturnWithItems[]>();
    if (orderIds.length === 0) return out;
    const rows = await this.db
      .select()
      .from(returns)
      .where(inArray(returns.orderId, orderIds))
      .orderBy(desc(returns.requestedAt));
    if (rows.length === 0) return out;
    const items = await this.db
      .select()
      .from(returnItems)
      .where(
        inArray(
          returnItems.returnId,
          rows.map((r) => r.id),
        ),
      );
    for (const row of rows) {
      const full = { ...row, items: items.filter((i) => i.returnId === row.id) };
      out.set(row.orderId, [...(out.get(row.orderId) ?? []), full]);
    }
    return out;
  }

  async pickupsFor(all: ReturnWithItems[]): Promise<Map<string, ShipmentRow>> {
    const ids = all.map((r) => r.pickupShipmentId).filter((id): id is string => id !== null);
    const out = new Map<string, ShipmentRow>();
    if (ids.length === 0) return out;
    const rows = await this.db.select().from(shipments).where(inArray(shipments.id, ids));
    for (const row of rows) out.set(row.id, row);
    return out;
  }

  private async forwardShipment(orderId: string): Promise<ShipmentRow | null> {
    const [row] = await this.db
      .select()
      .from(shipments)
      .where(and(eq(shipments.orderId, orderId), eq(shipments.kind, 'forward')))
      .limit(1);
    return row ?? null;
  }

  /** An exchange swaps each item for another variant of the same product that is in stock. */
  private async checkReplacements(
    order: OrderWithItems,
    body: RequestReturnBody,
    market: MarketRecord,
  ): Promise<void> {
    const wanted = body.items.map((i) => i.replacementVariantId);
    if (wanted.some((v) => !v)) {
      throw problem('replacement_required', 'Choose a replacement size for each item');
    }
    const ids = [
      ...new Set([
        ...wanted.filter((v): v is string => !!v),
        ...order.items.map((i) => i.variantId),
      ]),
    ];
    const rows = await this.db
      .select({ id: variants.id, productId: variants.productId })
      .from(variants)
      .where(inArray(variants.id, ids));
    const productOf = new Map(rows.map((r) => [r.id, r.productId]));
    for (const line of body.items) {
      const original = order.items.find((i) => i.id === line.orderItemId)!;
      const replacement = line.replacementVariantId!;
      if (productOf.get(replacement) !== productOf.get(original.variantId)) {
        throw problem(
          'replacement_invalid',
          'The replacement must be another size of the same product',
        );
      }
    }
    const warehouse = await this.inventory.warehouseFor(market.code);
    const available = await this.inventory.available(
      wanted.filter((v): v is string => !!v),
      warehouse.id,
    );
    for (const line of body.items) {
      if ((available.get(line.replacementVariantId!) ?? 0) < line.quantity) {
        throw problem('replacement_sold_out', 'That size is out of stock', {
          variantId: line.replacementVariantId,
        });
      }
    }
  }
}

function photoPrefix(market: string, userId: string): string {
  return `returns/${market}/${userId}/`;
}

function problem(code: string, message: string, extra: Record<string, unknown> = {}) {
  return new UnprocessableEntityException({
    statusCode: 422,
    error: 'Unprocessable Entity',
    code,
    message,
    ...extra,
  });
}
