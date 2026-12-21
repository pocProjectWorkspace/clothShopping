import { ORDER_STATUSES } from '../db/schema';
import type { OrderStatus } from '../db/schema';

export { ORDER_STATUSES };
export type { OrderStatus };

/** The diagram in docs/03-app-flow.md, as data. Anything not listed here is refused. */
export const TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  pending_payment: ['placed', 'cancelled'],
  placed: ['packed', 'cancelled'],
  packed: ['shipped', 'cancelled'],
  shipped: ['delivered', 'rto'],
  delivered: ['return_requested', 'closed'],
  return_requested: ['closed'],
  cancelled: [],
  rto: [],
  closed: [],
};

export class InvalidTransitionError extends Error {
  constructor(
    readonly from: string,
    readonly to: string,
  ) {
    super(`An order cannot go from ${from} to ${to}`);
    this.name = 'InvalidTransitionError';
  }
}

export function isOrderStatus(value: string): value is OrderStatus {
  return (ORDER_STATUSES as readonly string[]).includes(value);
}

export function canTransition(from: string, to: string): boolean {
  if (!isOrderStatus(from) || !isOrderStatus(to)) return false;
  return TRANSITIONS[from].includes(to);
}

export function assertTransition(from: string, to: string): void {
  if (!canTransition(from, to)) throw new InvalidTransitionError(from, to);
}

export function isTerminal(status: OrderStatus): boolean {
  return TRANSITIONS[status].length === 0;
}

/** Statuses from which the shopper may still cancel (before dispatch, ORD-2). */
export const CANCELLABLE_BY_SHOPPER: readonly OrderStatus[] = [
  'pending_payment',
  'placed',
  'packed',
];
