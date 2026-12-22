import type { OrderStatus } from '../db/schema';
import { canTransition } from '../orders/order-status';

/**
 * True while the order has not left the warehouse (ORD-2: cancel before dispatch). An unpaid
 * order is not cancelled by hand; the payment timeout does that, so a late capture cannot
 * land on a cancelled order.
 */
export function canCancel(status: OrderStatus): boolean {
  return canTransition(status, 'cancelled') && status !== 'pending_payment';
}
