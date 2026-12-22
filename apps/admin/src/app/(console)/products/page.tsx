'use client';

import { marketCodes, t } from '@kapda/catalog';
import type { AdminProductView, MessageKey } from '@kapda/catalog';
import Link from 'next/link';
import { useState } from 'react';

import { DataTable, FilterChips, formatDateTime, useList } from '@/components/DataTable';
import type { Column } from '@/components/DataTable';
import { fetchAdminProducts } from '@/lib/admin-api';

const STATUSES = ['draft', 'live', 'archived'] as const;

export default function ProductsPage() {
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const list = useList(
    async () => (await fetchAdminProducts({ q: search, status, pageSize: 100 })).items,
    [search, status],
  );

  const columns: Column<AdminProductView>[] = [
    {
      key: 'title',
      header: t('admin.products.product'),
      render: (p) => (
        <Link
          href={`/products/${p.id}`}
          className="font-semibold underline-offset-2 hover:underline"
        >
          {p.title}
        </Link>
      ),
      sort: (a, b) => a.title.localeCompare(b.title),
    },
    { key: 'category', header: t('admin.products.category'), render: (p) => p.categorySlug },
    {
      key: 'status',
      header: t('admin.products.status'),
      render: (p) => t(`admin.products.status.${p.status}` as MessageKey),
    },
    ...marketCodes.map((market): Column<AdminProductView> => ({
      key: `market-${market}`,
      header: market,
      render: (p) =>
        p.markets[market]?.active ? (
          <span className="font-semibold text-success">{t('admin.products.on')}</span>
        ) : (
          <span className="text-muted">{t('admin.products.off')}</span>
        ),
    })),
    {
      key: 'variants',
      header: t('admin.products.variants'),
      render: (p) => p.variants.length,
      align: 'right',
    },
    {
      key: 'updatedAt',
      header: t('admin.products.updated'),
      render: (p) => formatDateTime(p.updatedAt),
      sort: (a, b) => a.updatedAt.localeCompare(b.updatedAt),
    },
  ];

  return (
    <section>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold">{t('admin.products.title')}</h1>
          <p className="mt-1 text-sm text-muted">{t('admin.products.hint')}</p>
        </div>
        <Link
          href="/products/new"
          className="tap inline-flex items-center justify-center rounded-pill bg-coral px-5 text-sm font-bold text-white"
        >
          {t('admin.products.new')}
        </Link>
      </div>
      <form
        role="search"
        className="mb-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(q.trim());
        }}
      >
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label={t('admin.products.search')}
          placeholder={t('admin.products.search')}
          className="w-full max-w-md rounded-card border border-line bg-white px-3 py-2 text-base"
        />
        <button
          type="submit"
          className="tap inline-flex items-center justify-center rounded-pill border-2 border-ink px-4 text-sm font-bold"
        >
          {t('search.title')}
        </button>
      </form>
      <FilterChips
        options={STATUSES.map((s) => ({
          value: s,
          label: t(`admin.products.status.${s}` as MessageKey),
        }))}
        value={status}
        onChange={setStatus}
      />
      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={(p) => p.id}
        state={list.state}
        emptyHint={t('admin.products.emptyHint')}
        onRetry={list.reload}
        actions={(p) => (
          <Link
            href={`/products/${p.id}`}
            className="tap inline-flex items-center font-semibold underline"
          >
            {t('admin.products.edit')}
          </Link>
        )}
      />
    </section>
  );
}
