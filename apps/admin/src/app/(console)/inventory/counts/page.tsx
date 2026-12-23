'use client';

import { t } from '@kapda/catalog';
import type {
  CategoryView,
  MessageKey,
  StockCountScope,
  StockCountSummaryView,
} from '@kapda/catalog';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { DataTable, FilterChips, formatDateTime, useList } from '@/components/DataTable';
import type { Column } from '@/components/DataTable';
import { fetchCategories, fetchStockCounts, openStockCount } from '@/lib/admin-api';
import { ApiError } from '@/lib/api';
import { describeScope } from '@/lib/stock-counts';

const STATUSES = ['open', 'submitted', 'approved', 'cancelled'] as const;
const input = 'rounded-card border border-line bg-white px-3 py-2 text-base';
const button =
  'tap inline-flex items-center justify-center rounded-pill px-4 text-sm font-bold disabled:opacity-50';

export default function StockCountsPage() {
  const router = useRouter();
  const [status, setStatus] = useState<string>('open');
  const list = useList(() => fetchStockCounts(status), [status]);
  const [categories, setCategories] = useState<CategoryView[]>([]);
  const [kind, setKind] = useState<StockCountScope['kind']>('bin');
  const [bin, setBin] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    fetchCategories()
      .then(setCategories)
      .catch(() => setCategories([]));
  }, []);

  const open = async () => {
    const scope: StockCountScope =
      kind === 'bin'
        ? { kind, bin: bin.trim() }
        : kind === 'category'
          ? { kind, categoryId }
          : { kind };
    setBusy(true);
    setNotice(null);
    try {
      const count = await openStockCount(scope);
      router.push(`/inventory/counts/${count.id}`);
    } catch (err) {
      setNotice({
        kind: 'error',
        text: t('admin.inventory.failed', {
          reason: err instanceof ApiError ? err.body.message : '',
        }),
      });
      setBusy(false);
    }
  };

  const columns: Column<StockCountSummaryView>[] = [
    {
      key: 'scope',
      header: t('admin.inventory.countScope'),
      render: (r) => <span className="font-semibold">{describeScope(r.scope, categories)}</span>,
    },
    {
      key: 'progress',
      header: t('admin.inventory.counted'),
      render: (r) =>
        t('admin.inventory.countLines', { counted: r.countedLines, lines: r.lineCount }),
    },
    {
      key: 'differences',
      header: t('admin.inventory.difference'),
      render: (r) => r.differences,
      align: 'right',
      sort: (a, b) => a.differences - b.differences,
    },
    {
      key: 'status',
      header: t('admin.inventory.status'),
      render: (r) => t(`admin.inventory.countStatus.${r.status}` as MessageKey),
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
      <h1 className="text-xl font-extrabold">{t('admin.inventory.counts')}</h1>
      <p className="mt-1 mb-4 text-sm text-muted">{t('admin.inventory.countsHint')}</p>
      <form
        aria-label={t('admin.inventory.openCount')}
        className="mb-6 flex flex-wrap items-end gap-3 rounded-card border border-line bg-white p-4"
        onSubmit={(e) => {
          e.preventDefault();
          void open();
        }}
      >
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {t('admin.inventory.countScope')}
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as StockCountScope['kind'])}
            className={input}
          >
            <option value="bin">{t('admin.inventory.scope.bin')}</option>
            <option value="category">{t('admin.inventory.scope.category')}</option>
            <option value="full">{t('admin.inventory.scope.full')}</option>
          </select>
        </label>
        {kind === 'bin' && (
          <label className="flex flex-col gap-1 text-sm font-semibold">
            {t('admin.inventory.countBin')}
            <input
              required
              maxLength={40}
              value={bin}
              onChange={(e) => setBin(e.target.value)}
              className={`${input} w-40`}
            />
          </label>
        )}
        {kind === 'category' && (
          <label className="flex flex-col gap-1 text-sm font-semibold">
            {t('admin.inventory.countCategory')}
            <select
              required
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className={input}
            >
              <option value="">—</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <button type="submit" disabled={busy} className={`${button} bg-coral text-white`}>
          {t('admin.inventory.openCount')}
        </button>
      </form>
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
      <FilterChips
        options={STATUSES.map((s) => ({
          value: s,
          label: t(`admin.inventory.countStatus.${s}` as MessageKey),
        }))}
        value={status}
        onChange={setStatus}
      />
      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={(r) => r.id}
        state={list.state}
        emptyHint={t('admin.inventory.countsEmpty')}
        onRetry={list.reload}
        actions={(r) => (
          <Link href={`/inventory/counts/${r.id}`} className={`${button} border-2 border-ink`}>
            {t('admin.inventory.openCountLink')}
          </Link>
        )}
      />
    </section>
  );
}
