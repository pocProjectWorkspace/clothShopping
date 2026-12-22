'use client';

import { t } from '@kapda/catalog';
import type { AdminReturnView, MessageKey } from '@kapda/catalog';
import { useState } from 'react';

import { DataTable, FilterChips, formatDateTime, useList } from '@/components/DataTable';
import type { Column } from '@/components/DataTable';
import { approveReturn, fetchReturns, receiveReturn, rejectReturn } from '@/lib/admin-api';
import { ApiError } from '@/lib/api';
import { useSessionStore } from '@/store/session';

const STATUSES = [
  'requested',
  'approved',
  'picked_up',
  'received',
  'refunded',
  'rejected',
] as const;
type Panel = { id: string; kind: 'reject' } | { id: string; kind: 'receive' };

export default function ReturnsPage() {
  const roles = useSessionStore((s) => s.user?.roles ?? []);
  const canDecide = roles.includes('support') || roles.includes('admin');
  const canReceive = roles.includes('warehouse') || roles.includes('admin');
  const [status, setStatus] = useState<string>('requested');
  const list = useList(() => fetchReturns(status), [status]);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [note, setNote] = useState('');
  const [conditions, setConditions] = useState<Record<string, 'good' | 'damaged'>>({});
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const act = async (ret: AdminReturnView, run: () => Promise<AdminReturnView>) => {
    setBusy(true);
    setNotice(null);
    try {
      const updated = await run();
      setNotice({
        kind: 'ok',
        text: t('admin.returns.done', {
          kind: t(`orders.returnKind.${updated.kind}` as MessageKey),
          id: updated.orderNumber,
          status: t(`orders.returnStatus.${updated.status}` as MessageKey),
        }),
      });
      list.setRows(list.rows.filter((r) => r.id !== ret.id));
      setPanel(null);
      setNote('');
      setConditions({});
    } catch (err) {
      setNotice({
        kind: 'error',
        text: t('admin.returns.failed', {
          reason: err instanceof ApiError ? err.body.message : '',
        }),
      });
    } finally {
      setBusy(false);
    }
  };

  const columns: Column<AdminReturnView>[] = [
    {
      key: 'order',
      header: t('admin.returns.order'),
      render: (r) => <span className="font-semibold">{r.orderNumber}</span>,
    },
    {
      key: 'kind',
      header: t('admin.returns.kind'),
      render: (r) => t(`orders.returnKind.${r.kind}` as MessageKey),
    },
    {
      key: 'reason',
      header: t('admin.returns.reason'),
      render: (r) => t(`return.reason.${r.reason}` as MessageKey),
    },
    {
      key: 'items',
      header: t('admin.returns.items'),
      render: (r) => r.items.reduce((n, i) => n + i.quantity, 0),
      align: 'right',
    },
    {
      key: 'status',
      header: t('admin.returns.status'),
      render: (r) => t(`orders.returnStatus.${r.status}` as MessageKey),
    },
    {
      key: 'requestedAt',
      header: t('admin.returns.requested'),
      render: (r) => formatDateTime(r.requestedAt),
      sort: (a, b) => a.requestedAt.localeCompare(b.requestedAt),
    },
  ];

  const button =
    'tap inline-flex items-center justify-center rounded-pill px-4 text-sm font-bold disabled:opacity-50';

  return (
    <section>
      <h1 className="text-xl font-extrabold">{t('admin.returns.title')}</h1>
      <p className="mt-1 mb-4 text-sm text-muted">{t('admin.returns.hint')}</p>
      <FilterChips
        options={STATUSES.map((s) => ({
          value: s,
          label: t(`orders.returnStatus.${s}` as MessageKey),
        }))}
        value={status}
        onChange={(v) => {
          setStatus(v);
          setPanel(null);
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
        emptyHint={t('admin.returns.emptyHint')}
        onRetry={list.reload}
        actions={(r) => (
          <span className="inline-flex gap-2">
            {canDecide && r.status === 'requested' && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void act(r, () => approveReturn(r.id))}
                  className={`${button} bg-coral text-white`}
                >
                  {t('admin.returns.approve')}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setPanel({ id: r.id, kind: 'reject' })}
                  className={`${button} border-2 border-ink`}
                >
                  {t('admin.returns.reject')}
                </button>
              </>
            )}
            {canReceive && (r.status === 'approved' || r.status === 'picked_up') && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setPanel({ id: r.id, kind: 'receive' })}
                className={`${button} bg-coral text-white`}
              >
                {t('admin.returns.receive')}
              </button>
            )}
          </span>
        )}
        expanded={(r) => {
          if (panel?.id !== r.id) return null;
          if (panel.kind === 'reject') {
            return (
              <form
                className="flex flex-wrap items-end gap-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void act(r, () => rejectReturn(r.id, note.trim()));
                }}
              >
                <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
                  {t('admin.returns.rejectNote')}
                  <input
                    required
                    minLength={1}
                    maxLength={500}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    className="rounded-card border border-line bg-white px-3 py-2 text-base"
                  />
                </label>
                <button type="submit" disabled={busy} className={`${button} bg-ink text-white`}>
                  {t('admin.returns.confirmReject')}
                </button>
                <button
                  type="button"
                  onClick={() => setPanel(null)}
                  className={`${button} border-2 border-ink`}
                >
                  {t('admin.returns.cancel')}
                </button>
              </form>
            );
          }
          return (
            <form
              className="flex flex-col gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                void act(r, () =>
                  receiveReturn(
                    r.id,
                    r.items.map((i) => ({
                      orderItemId: i.orderItemId,
                      condition: conditions[i.orderItemId] ?? 'good',
                    })),
                  ),
                );
              }}
            >
              {r.items.map((i) => (
                <label key={i.orderItemId} className="flex items-center gap-3 text-sm">
                  <span className="w-40 truncate font-semibold">
                    {i.orderItemId.slice(0, 8)} × {i.quantity}
                  </span>
                  <span className="text-muted">{t('admin.returns.condition')}</span>
                  <select
                    value={conditions[i.orderItemId] ?? 'good'}
                    onChange={(e) =>
                      setConditions((c) => ({
                        ...c,
                        [i.orderItemId]: e.target.value as 'good' | 'damaged',
                      }))
                    }
                    className="rounded-card border border-line bg-white px-3 py-2"
                  >
                    <option value="good">{t('admin.returns.good')}</option>
                    <option value="damaged">{t('admin.returns.damaged')}</option>
                  </select>
                </label>
              ))}
              <span className="flex gap-2">
                <button type="submit" disabled={busy} className={`${button} bg-ink text-white`}>
                  {t('admin.returns.confirmReceive')}
                </button>
                <button
                  type="button"
                  onClick={() => setPanel(null)}
                  className={`${button} border-2 border-ink`}
                >
                  {t('admin.returns.cancel')}
                </button>
              </span>
            </form>
          );
        }}
      />
    </section>
  );
}
