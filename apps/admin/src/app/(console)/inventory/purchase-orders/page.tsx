'use client';

import { formatMoney, t } from '@kapda/catalog';
import type { MessageKey, PurchaseOrderStatus, PurchaseOrderSummaryView } from '@kapda/catalog';
import Link from 'next/link';
import { useState } from 'react';

import { DataTable, FilterChips, formatDateTime, useList } from '@/components/DataTable';
import type { Column } from '@/components/DataTable';
import { fetchPurchaseOrders } from '@/lib/admin-api';

const STATUSES: PurchaseOrderStatus[] = [
  'draft',
  'sent',
  'partly_received',
  'received',
  'cancelled',
];
const button =
  'tap inline-flex items-center justify-center rounded-pill px-4 text-sm font-bold disabled:opacity-50';

export default function PurchaseOrdersPage() {
  const [status, setStatus] = useState<string>('');
  const list = useList(() => fetchPurchaseOrders(status as PurchaseOrderStatus | ''), [status]);

  const columns: Column<PurchaseOrderSummaryView>[] = [
    {
      key: 'number',
      header: t('admin.inventory.poNumber'),
      render: (r) => <span className="font-semibold">{r.number}</span>,
      sort: (a, b) => a.number.localeCompare(b.number),
    },
    {
      key: 'supplier',
      header: t('admin.inventory.poSupplier'),
      render: (r) => r.supplierName,
      sort: (a, b) => a.supplierName.localeCompare(b.supplierName),
    },
    {
      key: 'status',
      header: t('admin.inventory.status'),
      render: (r) => t(`admin.inventory.poStatus.${r.status}` as MessageKey),
    },
    {
      key: 'expected',
      header: t('admin.inventory.poExpected'),
      render: (r) => r.expectedAt ?? '—',
      sort: (a, b) => (a.expectedAt ?? '').localeCompare(b.expectedAt ?? ''),
    },
    {
      key: 'units',
      header: t('admin.inventory.poUnits'),
      render: (r) => `${r.unitsReceived} / ${r.unitsOrdered}`,
      align: 'right',
    },
    {
      key: 'total',
      header: t('admin.inventory.poTotal'),
      render: (r) => formatMoney(r.totalCost, r.currency),
      align: 'right',
      sort: (a, b) => a.totalCost - b.totalCost,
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
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold">{t('admin.inventory.purchaseOrders')}</h1>
          <p className="mt-1 mb-4 text-sm text-muted">{t('admin.inventory.purchaseOrdersHint')}</p>
        </div>
        <Link href="/inventory/purchase-orders/new" className={`${button} bg-coral text-white`}>
          {t('admin.inventory.newPurchaseOrder')}
        </Link>
      </div>
      <FilterChips
        options={[
          { value: '', label: t('admin.filter.all') },
          ...STATUSES.map((s) => ({
            value: s,
            label: t(`admin.inventory.poStatus.${s}` as MessageKey),
          })),
        ]}
        value={status}
        onChange={setStatus}
      />
      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={(r) => r.id}
        state={list.state}
        emptyHint={t('admin.inventory.purchaseOrdersEmpty')}
        onRetry={list.reload}
        actions={(r) => (
          <Link
            href={`/inventory/purchase-orders/${r.id}`}
            className={`${button} border-2 border-ink`}
          >
            {t('admin.inventory.poOpen')}
          </Link>
        )}
      />
    </section>
  );
}
