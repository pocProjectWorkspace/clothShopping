import type { ShipmentView } from '@kapda/catalog';

import type { ShipmentRow } from '../db/schema';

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
