'use client';

import { formatMoney, t } from '@kapda/catalog';
import type { AdminRefundView, MessageKey } from '@kapda/catalog';
import { useState } from 'react';

import { DataTable, FilterChips, formatDateTime, useList } from '@/components/DataTable';
import type { Column } from '@/components/DataTable';
import { completeRefund, fetchRefunds } from '@/lib/admin-api';
import { ApiError } from '@/lib/api';
import { useSessionStore } from '@/store/session';

const STATUSES = ['pending', 'processing', 'refunded', 'failed'] as const;

function payoutText(r: AdminRefundView): string {
  if (r.method === 'original') return t('orders.paidOnline');
  if (!r.payoutDetails) return t('admin.refunds.awaitingDetails');
  return r.payoutDetails.kind === 'bank'
    ? `${r.payoutDetails.accountName} · ${r.payoutDetails.accountNumber}${r.payoutDetails.bankCode ? ` · ${r.payoutDetails.bankCode}` : ''}`
    : `${r.payoutDetails.provider} · ${r.payoutDetails.handle}`;
}

export default function RefundsPage() {
  const roles = useSessionStore((s) => s.user?.roles ?? []);
  const canPay = roles.includes('finance') || roles.includes('admin');
  const [status, setStatus] = useState<string>('pending');
  const list = useList(() => fetchRefunds(status), [status]);
  const [open, setOpen] = useState<string | null>(null);
  const [reference, setReference] = useState('');
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const complete = async (r: AdminRefundView) => {
    setBusy(true);
    setNotice(null);
    try {
      await completeRefund(r.id, reference.trim());
      setNotice({ kind: 'ok', text: t('admin.refunds.completed', { id: r.orderNumber }) });
      list.setRows(list.rows.filter((x) => x.id !== r.id));
      setOpen(null);
      setReference('');
    } catch (err) {
      setNotice({
        kind: 'error',
        text: t('admin.refunds.failed', {
          reason: err instanceof ApiError ? err.body.message : '',
        }),
      });
    } finally {
      setBusy(false);
    }
  };

  const columns: Column<AdminRefundView>[] = [
    {
      key: 'order',
      header: t('admin.refunds.order'),
      render: (r) => <span className="font-semibold">{r.orderNumber}</span>,
    },
    {
      key: 'amount',
      header: t('admin.refunds.amount'),
      render: (r) => formatMoney(r.amount, r.currency),
      align: 'right',
      sort: (a, b) => a.amount - b.amount,
    },
    { key: 'method', header: t('admin.refunds.method'), render: (r) => r.method },
    {
      key: 'status',
      header: t('admin.refunds.status'),
      render: (r) =>
        t(`orders.refund.${r.status}` as MessageKey, { amount: '' }).trim() || r.status,
    },
    { key: 'payout', header: t('admin.refunds.payout'), render: payoutText },
    {
      key: 'createdAt',
      header: t('admin.refunds.created'),
      render: (r) => formatDateTime(r.createdAt),
      sort: (a, b) => a.createdAt.localeCompare(b.createdAt),
    },
  ];

  return (
    <section>
      <h1 className="text-xl font-extrabold">{t('admin.refunds.title')}</h1>
      <p className="mt-1 mb-4 text-sm text-muted">{t('admin.refunds.hint')}</p>
      <FilterChips
        options={STATUSES.map((s) => ({ value: s, label: s }))}
        value={status}
        onChange={(v) => {
          setStatus(v);
          setOpen(null);
        }}
      />
      {notice && (
        <p
          role="status"
          className={`mb-4 rounded-card px-4 py-3 text-sm font-semibold ${
            notice.kind === 'ok' ? 'bg-success/10 text-success' : 'bg-coral-soft text-coral'
          }`}
        >
          {notice.text}
        </p>
      )}
      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={(r) => r.id}
        state={list.state}
        emptyHint={t('admin.refunds.emptyHint')}
        onRetry={list.reload}
        actions={(r) =>
          canPay && r.method !== 'original' && r.status === 'pending' && r.payoutDetails ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => setOpen(r.id)}
              className="tap inline-flex items-center justify-center rounded-pill bg-coral px-4 text-sm font-bold text-white disabled:opacity-50"
            >
              {t('admin.refunds.complete')}
            </button>
          ) : null
        }
        expanded={(r) =>
          open === r.id ? (
            <form
              className="flex flex-wrap items-end gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                void complete(r);
              }}
            >
              <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
                {t('admin.refunds.reference')}
                <input
                  required
                  minLength={2}
                  maxLength={100}
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  className="rounded-card border border-line bg-white px-3 py-2 text-base"
                />
              </label>
              <button
                type="submit"
                disabled={busy}
                className="tap inline-flex items-center justify-center rounded-pill bg-ink px-4 text-sm font-bold text-white disabled:opacity-50"
              >
                {t('admin.refunds.complete')}
              </button>
              <button
                type="button"
                onClick={() => setOpen(null)}
                className="tap inline-flex items-center justify-center rounded-pill border-2 border-ink px-4 text-sm font-bold"
              >
                {t('admin.returns.cancel')}
              </button>
            </form>
          ) : null
        }
      />
    </section>
  );
}
