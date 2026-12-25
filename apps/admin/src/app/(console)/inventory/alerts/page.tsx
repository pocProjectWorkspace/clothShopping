'use client';

import { t } from '@kapda/catalog';
import type { MessageKey, StockAlertView } from '@kapda/catalog';
import Link from 'next/link';
import { useState } from 'react';

import { DataTable, FilterChips, formatDateTime, useList } from '@/components/DataTable';
import type { Column } from '@/components/DataTable';
import { fetchStockAlerts } from '@/lib/admin-api';

const button =
  'tap inline-flex items-center justify-center rounded-pill px-4 text-sm font-bold disabled:opacity-50';

export default function StockAlertsPage() {
  const [status, setStatus] = useState<'open' | 'resolved'>('open');
  const list = useList(() => fetchStockAlerts(status), [status]);

  const columns: Column<StockAlertView>[] = [
    {
      key: 'kind',
      header: t('admin.inventory.alertKind'),
      render: (r) => (
        <span
          className={`rounded-pill px-2 py-0.5 text-xs font-bold ${
            r.kind === 'out' ? 'bg-coral text-white' : 'bg-coral-soft text-coral'
          }`}
        >
          {t(`admin.inventory.alertKind.${r.kind}` as MessageKey)}
        </span>
      ),
      sort: (a, b) => a.kind.localeCompare(b.kind),
    },
    {
      key: 'product',
      header: t('admin.inventory.product'),
      render: (r) => <span className="font-semibold">{r.productTitle}</span>,
      sort: (a, b) => a.productTitle.localeCompare(b.productTitle),
    },
    {
      key: 'sku',
      header: t('admin.inventory.sku'),
      render: (r) => `${r.sku} · ${r.size} · ${r.colour}`,
    },
    {
      key: 'available',
      header: t('admin.inventory.available'),
      render: (r) => r.available,
      align: 'right',
      sort: (a, b) => a.available - b.available,
    },
    {
      key: 'reorderPoint',
      header: t('admin.inventory.reorderPoint'),
      render: (r) => r.reorderPoint,
      align: 'right',
    },
    {
      key: 'reorderQty',
      header: t('admin.inventory.reorderQty'),
      render: (r) => r.reorderQty,
      align: 'right',
    },
    {
      key: 'openedAt',
      header: t('admin.inventory.alertOpened'),
      render: (r) => formatDateTime(r.openedAt),
      sort: (a, b) => a.openedAt.localeCompare(b.openedAt),
    },
    ...(status === 'resolved'
      ? [
          {
            key: 'resolvedAt',
            header: t('admin.inventory.alertResolvedAt'),
            render: (r: StockAlertView) => (r.resolvedAt ? formatDateTime(r.resolvedAt) : '—'),
          },
        ]
      : []),
  ];

  return (
    <section>
      <p className="text-sm">
        <Link href="/inventory" className="underline">
          {t('admin.inventory.title')}
        </Link>
      </p>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold">{t('admin.inventory.alerts')}</h1>
          <p className="mt-1 mb-4 text-sm text-muted">{t('admin.inventory.alertsHint')}</p>
        </div>
        <Link href="/inventory/purchase-orders/new" className={`${button} bg-coral text-white`}>
          {t('admin.inventory.newPurchaseOrder')}
        </Link>
      </div>
      <FilterChips
        options={[
          { value: 'open', label: t('admin.inventory.alertsOpen') },
          { value: 'resolved', label: t('admin.inventory.alertsResolved') },
        ]}
        value={status}
        onChange={(v) => setStatus(v as 'open' | 'resolved')}
      />
      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={(r) => r.id}
        state={list.state}
        emptyHint={t('admin.inventory.alertsEmpty')}
        onRetry={list.reload}
      />
    </section>
  );
}
