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

/** Payout details are personal data: only finance (and admin) see them; others get a masked form. */
export function maskPayout(details: RefundRow['payoutDetails']): RefundRow['payoutDetails'] {
  if (!details) return null;
  const last4 = (v: string) => `••••${v.slice(-4)}`;
  return details.kind === 'bank'
    ? {
        kind: 'bank',
        accountName: details.accountName,
        accountNumber: last4(details.accountNumber),
        bankCode: null,
      }
    : { kind: 'wallet', provider: details.provider, handle: last4(details.handle) };
}

export function toAdminRefundView(
  row: RefundRow,
  order: { id: string; number: string; market: AdminRefundView['market'] },
  showPayout = true,
): AdminRefundView {
  return {
    ...toRefundView(row),
    orderId: order.id,
    orderNumber: order.number,
    market: order.market,
    reason: row.reason,
    providerRefundId: row.providerRefundId,
    payoutDetails: showPayout ? row.payoutDetails : maskPayout(row.payoutDetails),
    payoutReference: row.payoutReference,
    updatedAt: row.updatedAt.toISOString(),
  };
}
