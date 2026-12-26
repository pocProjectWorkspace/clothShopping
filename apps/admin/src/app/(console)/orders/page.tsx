'use client';

import { formatMoney, t } from '@kapda/catalog';
import type { AdminOrderSummaryView, MessageKey } from '@kapda/catalog';
import Link from 'next/link';
import { useState } from 'react';

import { DataTable, FilterChips, formatDateTime, useList } from '@/components/DataTable';
import type { Column } from '@/components/DataTable';
import { fetchAdminOrders } from '@/lib/admin-api';

const STATUSES = [
  'pending_payment',
  'placed',
  'packed',
  'shipped',
  'delivered',
  'return_requested',
  'closed',
  'cancelled',
  'rto',
] as const;

/** Support finds an order by its number or the shopper's phone (ADM-2). */
export default function OrdersPage() {
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const list = useList(
    async () => (await fetchAdminOrders({ q: search, status, pageSize: 100 })).items,
    [search, status],
  );

  const columns: Column<AdminOrderSummaryView>[] = [
    {
      key: 'number',
      header: t('admin.orders.number'),
      render: (o) => (
        <Link href={`/orders/${o.id}`} className="font-semibold underline">
          {o.number}
        </Link>
      ),
    },
    {
      key: 'placed',
      header: t('admin.orders.placed'),
      render: (o) => formatDateTime(o.placedAt ?? o.createdAt),
      sort: (a, b) => (a.placedAt ?? a.createdAt).localeCompare(b.placedAt ?? b.createdAt),
    },
    {
      key: 'status',
      header: t('admin.orders.status'),
      render: (o) => t(`orders.status.${o.status}` as MessageKey),
    },
    {
      key: 'customer',
      header: t('admin.orders.customer'),
      render: (o) => (
        <span>
          {o.customer.name ?? '—'}
          <span className="block text-xs text-muted">{o.customer.phone ?? ''}</span>
        </span>
      ),
    },
    {
      key: 'payment',
      header: t('admin.queue.payment'),
      render: (o) =>
        o.paymentMethod === 'cod' ? t('orders.payOnDelivery') : t('orders.paidOnline'),
    },
    { key: 'items', header: t('admin.queue.items'), render: (o) => o.itemCount, align: 'right' },
    {
      key: 'total',
      header: t('admin.queue.total'),
      render: (o) => formatMoney(o.total, o.currency),
      align: 'right',
      sort: (a, b) => a.total - b.total,
    },
  ];

  return (
    <section>
      <h1 className="text-xl font-extrabold">{t('admin.orders.title')}</h1>
      <p className="mt-1 mb-4 text-sm text-muted">{t('admin.orders.hint')}</p>
      <form
        role="search"
        className="mb-4 flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(q.trim());
        }}
      >
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('admin.orders.search')}
          aria-label={t('admin.orders.search')}
          className="rounded-card border border-line bg-white px-3 py-2 text-sm sm:w-80"
        />
        <button
          type="submit"
          className="tap inline-flex items-center justify-center rounded-pill bg-coral px-4 text-sm font-bold text-white"
        >
          {t('admin.orders.find')}
        </button>
      </form>
      <FilterChips
        options={STATUSES.map((s) => ({ value: s, label: t(`orders.status.${s}` as MessageKey) }))}
        value={status}
        onChange={setStatus}
      />
      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={(o) => o.id}
        state={list.state}
        emptyHint={t('admin.orders.emptyHint')}
        onRetry={list.reload}
      />
    </section>
  );
}
