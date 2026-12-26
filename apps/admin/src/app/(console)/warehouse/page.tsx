'use client';

import { formatMoney, t } from '@kapda/catalog';
import type { Currency, WarehouseQueueEntryView } from '@kapda/catalog';
import Link from 'next/link';

import { DataTable, formatDateTime, formatDay, useList } from '@/components/DataTable';
import type { Column } from '@/components/DataTable';
import { fetchQueue } from '@/lib/admin-api';

/** Orders to pack, oldest promised date first. Each row opens its pick-and-pack screen. */
export default function WarehouseQueuePage() {
  const list = useList(fetchQueue, []);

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
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="text-xl font-extrabold">{t('admin.queue.title')}</h1>
        <Link
          href="/warehouse/handover"
          className="tap inline-flex items-center justify-center rounded-pill border-2 border-ink px-4 text-sm font-bold"
        >
          {t('admin.handover.title')}
        </Link>
      </div>
      <p className="mt-1 mb-4 text-sm text-muted">{t('admin.queue.hint')}</p>
      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={(r) => r.id}
        state={list.state}
        emptyHint={t('admin.queue.emptyHint')}
        onRetry={list.reload}
        actions={(r) => (
          <Link
            href={`/warehouse/${r.id}`}
            className="tap inline-flex items-center justify-center rounded-pill bg-coral px-4 text-sm font-bold text-white"
          >
            {t('admin.queue.pickAndPack')}
          </Link>
        )}
      />
    </section>
  );
}
