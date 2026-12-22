import type { AdminRefundView, RefundView } from '@kapda/catalog';

import type { RefundRow } from '../db/schema';

export function toRefundView(row: RefundRow): RefundView {
  return {
    id: row.id,
    amount: row.amount,
    currency: row.currency.trim() as RefundView['currency'],
    method: row.method,
    status: row.status,
    returnId: row.returnId,
    needsPayoutDetails:
      row.method !== 'original' && row.payoutDetails === null && row.status === 'pending',
    completedAt: row.completedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toAdminRefundView(
  row: RefundRow,
  order: { id: string; number: string; market: AdminRefundView['market'] },
): AdminRefundView {
  return {
    ...toRefundView(row),
    orderId: order.id,
    orderNumber: order.number,
    market: order.market,
    reason: row.reason,
    providerRefundId: row.providerRefundId,
    payoutDetails: row.payoutDetails,
    payoutReference: row.payoutReference,
    updatedAt: row.updatedAt.toISOString(),
  };
}
