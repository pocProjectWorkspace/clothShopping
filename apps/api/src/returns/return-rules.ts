import type { ReturnItemRow, ReturnRow } from '../db/schema';

export const MAX_RETURN_PHOTO_BYTES = 5 * 1024 * 1024;

/** Last moment a return may be requested: the end of the day `windowDays` after delivery, in UTC. */
export function returnableUntil(deliveredAt: Date, windowDays: number): Date {
  const d = new Date(deliveredAt);
  d.setUTCDate(d.getUTCDate() + windowDays);
  d.setUTCHours(23, 59, 59, 999);
  return d;
}

export interface ReturnWithItems extends ReturnRow {
  items: ReturnItemRow[];
}

/**
 * Units of each order item that may still be returned: ordered minus everything already in a
 * return that was not rejected.
 */
export function remainingQuantities(
  ordered: { id: string; quantity: number }[],
  existing: ReturnWithItems[],
): Map<string, number> {
  const left = new Map(ordered.map((i) => [i.id, i.quantity]));
  for (const r of existing) {
    if (r.status === 'rejected') continue;
    for (const item of r.items) {
      left.set(item.orderItemId, (left.get(item.orderItemId) ?? 0) - item.quantity);
    }
  }
  return left;
}
