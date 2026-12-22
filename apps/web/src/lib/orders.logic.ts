import type { OrderStatusView, OrderView } from '@kapda/catalog';

export type StepState = 'done' | 'current' | 'upcoming';
export interface TimelineStep {
  key: OrderStatusView;
  state: StepState;
}

const HAPPY_PATH: OrderStatusView[] = ['placed', 'packed', 'shipped', 'delivered'];

/**
 * The order's progress as steps for a vertical timeline. The happy path is placed, packed,
 * shipped, delivered; a cancellation replaces what is left with one terminal step, a parcel
 * returned to origin (`rto`) follows shipped, and a return follows delivered. The server owns
 * the state machine; this only decides how to draw the status it reports.
 */
export function timelineFor(status: OrderStatusView): TimelineStep[] {
  if (status === 'pending_payment') {
    return [
      { key: 'pending_payment', state: 'current' },
      ...HAPPY_PATH.map((key) => ({ key, state: 'upcoming' as const })),
    ];
  }
  if (status === 'cancelled') {
    return [
      { key: 'placed', state: 'done' },
      { key: 'cancelled', state: 'current' },
    ];
  }
  if (status === 'rto') {
    return [
      { key: 'placed', state: 'done' },
      { key: 'packed', state: 'done' },
      { key: 'shipped', state: 'done' },
      { key: 'rto', state: 'current' },
    ];
  }
  const tail: TimelineStep[] =
    status === 'return_requested' || status === 'closed' ? [{ key: status, state: 'current' }] : [];
  const reached = tail.length > 0 ? HAPPY_PATH.length : HAPPY_PATH.indexOf(status);
  return [
    ...HAPPY_PATH.map((key, i) => ({
      key,
      state: (i < reached ? 'done' : i === reached ? 'current' : 'upcoming') as StepState,
    })),
    ...tail,
  ];
}

/** Units of each line not yet in a return the warehouse has not rejected. */
export function remainingToReturn(order: OrderView): Map<string, number> {
  const remaining = new Map(order.items.map((i) => [i.id, i.quantity]));
  for (const ret of order.returns) {
    if (ret.status === 'rejected') continue;
    for (const line of ret.items) {
      remaining.set(
        line.orderItemId,
        Math.max(0, (remaining.get(line.orderItemId) ?? 0) - line.quantity),
      );
    }
  }
  return remaining;
}

/** `12 Jan 2026` style, in the shopper's own time zone. Only used after hydration. */
export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' }).format(
    new Date(iso),
  );
}

export const MAX_RETURN_PHOTOS = 5;
export const MAX_RETURN_PHOTO_BYTES = 5 * 1024 * 1024;
