import type { ReturnView } from '@kapda/catalog';

import type { ShipmentRow } from '../db/schema';
import { toShipmentView } from '../fulfilment/shipment-view';
import type { ReturnWithItems } from './return-rules';

export function toReturnView(row: ReturnWithItems, pickup: ShipmentRow | null): ReturnView {
  return {
    id: row.id,
    kind: row.kind,
    status: row.status,
    reason: row.reason,
    note: row.note,
    photoCount: row.photos.length,
    items: row.items.map((i) => ({
      orderItemId: i.orderItemId,
      quantity: i.quantity,
      replacementVariantId: i.replacementVariantId,
      condition: i.condition,
    })),
    pickup: pickup ? toShipmentView(pickup) : null,
    decisionNote: row.decisionNote,
    exchangeOrderId: row.exchangeOrderId,
    requestedAt: row.requestedAt.toISOString(),
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
  };
}
