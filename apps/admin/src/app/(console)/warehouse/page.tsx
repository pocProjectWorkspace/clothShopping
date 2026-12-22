'use client';

import { formatMoney, t } from '@kapda/catalog';
import type { Currency, WarehouseQueueEntryView } from '@kapda/catalog';
import { useState } from 'react';

import { DataTable, formatDateTime, formatDay, useList } from '@/components/DataTable';
import type { Column } from '@/components/DataTable';
import { fetchQueue, packOrder } from '@/lib/admin-api';
import { ApiError } from '@/lib/api';

const API = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:4000';

export default function WarehouseQueuePage() {
  const list = useList(fetchQueue, []);
  const [notice, setNotice] = useState<{
    kind: 'ok' | 'error';
    text: string;
    labelUrl?: string;
  } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const pack = async (row: WarehouseQueueEntryView) => {
    setBusy(row.id);
    setNotice(null);
    try {
      const parcel = await packOrder(row.id);
      setNotice({
        kind: 'ok',
        text: t('admin.queue.packed', {
          number: row.number,
          courier: parcel.courier,
          awb: parcel.awb,
        }),
        labelUrl: `${API}/v1/admin/orders/${row.id}/label.pdf`,
      });
      list.setRows(list.rows.filter((r) => r.id !== row.id));
    } catch (err) {
      const reason = err instanceof ApiError ? err.body.message : '';
      setNotice({
        kind: 'error',
        text: t('admin.queue.packFailed', { number: row.number, reason }),
      });
    } finally {
      setBusy(null);
    }
  };

  const columns: Column<WarehouseQueueEntryView>[] = [
    {
      key: 'number',
      header: t('admin.queue.order'),
      render: (r) => <span className="font-semibold">{r.number}</span>,
    },
    {
      key: 'placedAt',
      header: t('admin.queue.placed'),
      render: (r) => formatDateTime(r.placedAt),
      sort: (a, b) => a.placedAt.localeCompare(b.placedAt),
    },
    {
      key: 'promisedBy',
      header: t('admin.queue.promised'),
      render: (r) => formatDay(r.promisedBy),
      sort: (a, b) => a.promisedBy.localeCompare(b.promisedBy),
    },
    {
      key: 'payment',
      header: t('admin.queue.payment'),
      render: (r) =>
        r.paymentMethod === 'cod' ? t('orders.payOnDelivery') : t('orders.paidOnline'),
    },
    { key: 'items', header: t('admin.queue.items'), render: (r) => r.itemCount, align: 'right' },
    {
      key: 'total',
      header: t('admin.queue.total'),
      render: (r) => formatMoney(r.total, r.currency as Currency),
      align: 'right',
      sort: (a, b) => a.total - b.total,
    },
  ];

  return (
    <section>
      <h1 className="text-xl font-extrabold">{t('admin.queue.title')}</h1>
      <p className="mt-1 mb-4 text-sm text-muted">{t('admin.queue.hint')}</p>
      {notice && (
        <p
          role="status"
          className={`mb-4 rounded-card px-4 py-3 text-sm font-semibold ${
            notice.kind === 'ok' ? 'bg-success/10 text-success' : 'bg-coral-soft text-coral'
          }`}
        >
          {notice.text}{' '}
          {notice.labelUrl && (
            <a href={notice.labelUrl} target="_blank" rel="noreferrer" className="underline">
              {t('admin.queue.label')}
            </a>
          )}
        </p>
      )}
      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={(r) => r.id}
        state={list.state}
        emptyHint={t('admin.queue.emptyHint')}
        onRetry={list.reload}
        actions={(r) => (
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void pack(r)}
            className="tap inline-flex items-center justify-center rounded-pill bg-coral px-4 text-sm font-bold text-white disabled:opacity-50"
          >
            {t('admin.queue.pack')}
          </button>
        )}
      />
    </section>
  );
}
