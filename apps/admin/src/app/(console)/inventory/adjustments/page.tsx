'use client';

import { formatMoney, t } from '@kapda/catalog';
import type { MessageKey, StockAdjustmentView } from '@kapda/catalog';
import Link from 'next/link';
import { useState } from 'react';

import { DataTable, FilterChips, formatDateTime, useList } from '@/components/DataTable';
import type { Column } from '@/components/DataTable';
import { approveAdjustment, fetchAdjustments, rejectAdjustment } from '@/lib/admin-api';
import { ApiError } from '@/lib/api';
import { useSessionStore } from '@/store/session';

const STATUSES = ['pending', 'applied', 'approved', 'rejected'] as const;
const button =
  'tap inline-flex items-center justify-center rounded-pill px-4 text-sm font-bold disabled:opacity-50';

export default function AdjustmentsPage() {
  const me = useSessionStore((s) => s.user);
  const isAdmin = me?.roles.includes('admin') ?? false;
  const [status, setStatus] = useState<string>('pending');
  const list = useList(() => fetchAdjustments(status), [status]);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const decide = async (row: StockAdjustmentView, run: () => Promise<StockAdjustmentView>) => {
    setBusy(true);
    setNotice(null);
    try {
      const updated = await run();
      list.setRows(list.rows.filter((r) => r.id !== row.id));
      setRejecting(null);
      setNote('');
      setNotice({
        kind: 'ok',
        text: t('admin.inventory.decided', {
          status: t(`admin.inventory.status.${updated.status}` as MessageKey).toLowerCase(),
        }),
      });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: t('admin.inventory.failed', {
          reason: err instanceof ApiError ? err.body.message : '',
        }),
      });
    } finally {
      setBusy(false);
    }
  };

  const columns: Column<StockAdjustmentView>[] = [
    {
      key: 'product',
      header: t('admin.inventory.product'),
      render: (r) => <span className="font-semibold">{r.productTitle}</span>,
    },
    { key: 'sku', header: t('admin.inventory.sku'), render: (r) => `${r.sku} · ${r.size}` },
    {
      key: 'delta',
      header: t('admin.inventory.delta'),
      render: (r) => (r.delta > 0 ? `+${r.delta}` : r.delta),
      align: 'right',
      sort: (a, b) => a.delta - b.delta,
    },
    {
      key: 'value',
      header: t('admin.inventory.value'),
      render: (r) => formatMoney(r.value, r.currency),
      align: 'right',
      sort: (a, b) => a.value - b.value,
    },
    {
      key: 'reason',
      header: t('admin.inventory.reason'),
      render: (r) => t(`admin.inventory.reason.${r.reason}` as MessageKey),
    },
    {
      key: 'note',
      header: t('admin.inventory.note'),
      render: (r) => r.note ?? r.decisionNote ?? '—',
    },
    {
      key: 'status',
      header: t('admin.inventory.status'),
      render: (r) => t(`admin.inventory.status.${r.status}` as MessageKey),
    },
    {
      key: 'createdAt',
      header: t('admin.inventory.requested'),
      render: (r) => formatDateTime(r.createdAt),
      sort: (a, b) => a.createdAt.localeCompare(b.createdAt),
    },
  ];

  return (
    <section>
      <p className="text-sm">
        <Link href="/inventory" className="underline">
          {t('admin.inventory.title')}
        </Link>
      </p>
      <h1 className="text-xl font-extrabold">{t('admin.inventory.adjustments')}</h1>
      <p className="mt-1 mb-4 text-sm text-muted">{t('admin.inventory.adjustmentsHint')}</p>
      <FilterChips
        options={STATUSES.map((s) => ({
          value: s,
          label: t(`admin.inventory.status.${s}` as MessageKey),
        }))}
        value={status}
        onChange={(v) => {
          setStatus(v);
          setRejecting(null);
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
        emptyHint={t('admin.inventory.adjustmentsEmpty')}
        onRetry={list.reload}
        actions={(r) =>
          isAdmin && r.status === 'pending' && r.requestedBy !== me?.id ? (
            <span className="inline-flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void decide(r, () => approveAdjustment(r.id))}
                className={`${button} bg-coral text-white`}
              >
                {t('admin.inventory.approve')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setRejecting(r.id)}
                className={`${button} border-2 border-ink`}
              >
                {t('admin.inventory.reject')}
              </button>
            </span>
          ) : null
        }
        expanded={(r) =>
          rejecting === r.id ? (
            <form
              className="flex flex-wrap items-end gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                void decide(r, () => rejectAdjustment(r.id, note.trim()));
              }}
            >
              <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
                {t('admin.inventory.rejectNote')}
                <input
                  required
                  maxLength={500}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="rounded-card border border-line bg-white px-3 py-2 text-base"
                />
              </label>
              <button type="submit" disabled={busy} className={`${button} bg-ink text-white`}>
                {t('admin.inventory.confirmReject')}
              </button>
              <button
                type="button"
                onClick={() => setRejecting(null)}
                className={`${button} border-2 border-ink`}
              >
                {t('admin.inventory.cancel')}
              </button>
            </form>
          ) : null
        }
      />
    </section>
  );
}
