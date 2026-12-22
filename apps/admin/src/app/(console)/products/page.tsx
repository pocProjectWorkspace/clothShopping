'use client';

import { marketCodes, t } from '@kapda/catalog';
import type { AdminProductView, MessageKey } from '@kapda/catalog';
import Link from 'next/link';
import { useState } from 'react';

import { DataTable, FilterChips, formatDateTime, useList } from '@/components/DataTable';
import type { Column } from '@/components/DataTable';
import { exportProductSheet, fetchAdminProducts, importProductSheet } from '@/lib/admin-api';
import { ApiError } from '@/lib/api';
import { marketCode } from '@/lib/market';

const STATUSES = ['draft', 'live', 'archived'] as const;

export default function ProductsPage() {
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [sheet, setSheet] = useState<{
    kind: 'ok' | 'error';
    text: string;
    rows?: string[];
  } | null>(null);
  const [importing, setImporting] = useState(false);

  const exportCsv = async () => {
    setSheet(null);
    try {
      const csv = await exportProductSheet();
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `products-${marketCode}-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setSheet({ kind: 'error', text: t('admin.table.error') });
    }
  };

  const importCsv = async (file: File | undefined) => {
    if (!file) return;
    setImporting(true);
    setSheet(null);
    try {
      const report = await importProductSheet(await file.text());
      setSheet({
        kind: 'ok',
        text: t('admin.products.imported', {
          rows: report.rows,
          created: report.variantsCreated,
          updated: report.variantsUpdated,
          prices: report.pricesSet,
          stock: report.stockAdjusted,
        }),
      });
      list.reload();
    } catch (err) {
      const body =
        err instanceof ApiError
          ? (err.body as { errors?: { row: number; column: string; message: string }[] })
          : null;
      setSheet({
        kind: 'error',
        text: t('admin.products.importFailed', {
          reason: err instanceof ApiError ? err.body.message : '',
        }),
        rows: body?.errors?.slice(0, 20).map((e) => t('admin.products.rowError', e)),
      });
    } finally {
      setImporting(false);
    }
  };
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
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void exportCsv()}
            className="tap inline-flex items-center justify-center rounded-pill border-2 border-ink px-4 text-sm font-bold"
          >
            {t('admin.products.export')}
          </button>
          <label
            className="tap inline-flex cursor-pointer items-center justify-center rounded-pill border-2 border-ink px-4 text-sm font-bold"
            title={t('admin.products.importHint')}
          >
            {importing ? t('admin.products.importing') : t('admin.products.import')}
            <input
              type="file"
              accept=".csv,text/csv"
              disabled={importing}
              onChange={(e) => void importCsv(e.target.files?.[0])}
              className="sr-only"
              aria-label={t('admin.products.import')}
            />
          </label>
          <Link
            href="/products/new"
            className="tap inline-flex items-center justify-center rounded-pill bg-coral px-5 text-sm font-bold text-white"
          >
            {t('admin.products.new')}
          </Link>
        </div>
      </div>
      {sheet && (
        <div
          role="status"
          className={`mb-4 rounded-card px-4 py-3 text-sm ${
            sheet.kind === 'ok' ? 'bg-success/10 text-success' : 'bg-coral-soft text-coral'
          }`}
        >
          <p className="font-semibold">{sheet.text}</p>
          {sheet.rows && (
            <ul className="mt-1 list-disc pl-5">
              {sheet.rows.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          )}
        </div>
      )}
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
