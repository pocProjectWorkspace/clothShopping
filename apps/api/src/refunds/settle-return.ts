import { and, eq, sql } from 'drizzle-orm';

import { returns } from '../db/schema';
import type { RefundRow } from '../db/schema';
import type { OrdersService, Tx } from '../orders/orders.service';

/**
 * Once a return's refund has been paid, the return is settled and the order closes when
 * nothing else on it is open. A plain function so the payments webhook and the refunds
 * service can share it without a module cycle.
 */
export async function settleReturnAfterRefund(
  tx: Tx,
  orders: OrdersService,
  refund: RefundRow,
  actorId: string | null,
): Promise<void> {
  if (!refund.returnId) return;
  const now = new Date();
  await tx
    .update(returns)
    .set({ status: 'refunded', resolvedAt: now, updatedAt: now })
    .where(and(eq(returns.id, refund.returnId), eq(returns.status, 'received')));
  const open = await tx
    .select({ id: returns.id })
    .from(returns)
    .where(
      and(
        eq(returns.orderId, refund.orderId),
        sql`${returns.status} not in ('rejected', 'refunded')`,
      ),
    );
  if (open.length > 0) return;
  const order = await orders.findById(refund.orderId, tx);
  if (order?.status === 'return_requested') {
    await orders.transition(
      refund.orderId,
      { to: 'closed', actorId, reason: 'returns settled' },
      tx,
    );
  }
}
