'use client';

import { t } from '@kapda/catalog';
import type { StockLevelView } from '@kapda/catalog';
import { useState } from 'react';

import { DataTable, useList } from '@/components/DataTable';
import type { Column } from '@/components/DataTable';
import { fetchStockLevels, saveStockSettings } from '@/lib/admin-api';
import { ApiError } from '@/lib/api';

const input = 'rounded-card border border-line bg-white px-3 py-2 text-base';
const button =
  'tap inline-flex items-center justify-center rounded-pill px-4 text-sm font-bold disabled:opacity-50';

export default function InventoryPage() {
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [low, setLow] = useState(false);
  const list = useList(
    async () => (await fetchStockLevels({ q: search, low, pageSize: 200 })).items,
    [search, low],
  );
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState({ binLocation: '', reorderPoint: 0, reorderQty: 0 });
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const open = (row: StockLevelView) => {
    setEditing(row.variantId);
    setDraft({
      binLocation: row.binLocation ?? '',
      reorderPoint: row.reorderPoint,
      reorderQty: row.reorderQty,
    });
    setNotice(null);
  };

  const save = async (row: StockLevelView) => {
    setBusy(true);
    try {
      const saved = await saveStockSettings(row.variantId, {
        binLocation: draft.binLocation.trim() || null,
        reorderPoint: draft.reorderPoint,
        reorderQty: draft.reorderQty,
      });
      list.setRows(list.rows.map((r) => (r.variantId === saved.variantId ? saved : r)));
      setEditing(null);
      setNotice({ kind: 'ok', text: t('admin.inventory.saved', { sku: row.sku }) });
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

  const columns: Column<StockLevelView>[] = [
    {
      key: 'product',
      header: t('admin.inventory.product'),
      render: (r) => <span className="font-semibold">{r.productTitle}</span>,
      sort: (a, b) => a.productTitle.localeCompare(b.productTitle),
    },
    { key: 'sku', header: t('admin.inventory.sku'), render: (r) => r.sku },
    { key: 'size', header: t('admin.inventory.size'), render: (r) => `${r.size} · ${r.colour}` },
    {
      key: 'onHand',
      header: t('admin.inventory.onHand'),
      render: (r) => r.onHand,
      align: 'right',
      sort: (a, b) => a.onHand - b.onHand,
    },
    {
      key: 'reserved',
      header: t('admin.inventory.reserved'),
      render: (r) => r.reserved,
      align: 'right',
    },
    {
      key: 'available',
      header: t('admin.inventory.available'),
      render: (r) => (
        <span className={r.low ? 'font-bold text-coral' : ''}>
          {r.available}
          {r.low && (
            <span className="ml-1 rounded-pill bg-coral-soft px-2 text-xs">
              {t('admin.inventory.lowBadge')}
            </span>
          )}
        </span>
      ),
      align: 'right',
      sort: (a, b) => a.available - b.available,
    },
    { key: 'bin', header: t('admin.inventory.bin'), render: (r) => r.binLocation ?? '—' },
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
  ];

  return (
    <section>
      <h1 className="text-xl font-extrabold">{t('admin.inventory.title')}</h1>
      <p className="mt-1 mb-4 text-sm text-muted">{t('admin.inventory.hint')}</p>
      <form
        role="search"
        className="mb-4 flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(q.trim());
        }}
      >
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label={t('admin.inventory.search')}
          placeholder={t('admin.inventory.search')}
          className={`${input} w-full max-w-md`}
        />
        <button type="submit" className={`${button} border-2 border-ink`}>
          {t('search.title')}
        </button>
        <label className="ml-2 flex items-center gap-2 text-sm font-semibold">
          <input
            type="checkbox"
            checked={low}
            onChange={(e) => setLow(e.target.checked)}
            className="size-4 accent-coral"
          />
          {t('admin.inventory.low')}
        </label>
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
      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={(r) => r.variantId}
        state={list.state}
        emptyHint={t('admin.inventory.emptyHint')}
        onRetry={list.reload}
        pageSize={50}
        actions={(r) => (
          <button
            type="button"
            onClick={() => open(r)}
            className={`${button} border-2 border-ink`}
            aria-label={`${t('admin.inventory.edit')} ${r.sku}`}
          >
            {t('admin.inventory.edit')}
          </button>
        )}
        expanded={(r) =>
          editing === r.variantId ? (
            <form
              className="flex flex-wrap items-end gap-3"
              aria-label={`${t('admin.inventory.edit')} ${r.sku}`}
              onSubmit={(e) => {
                e.preventDefault();
                void save(r);
              }}
            >
              <label className="flex flex-col gap-1 text-sm font-semibold">
                {t('admin.inventory.bin')}
                <input
                  value={draft.binLocation}
                  maxLength={40}
                  onChange={(e) => setDraft({ ...draft, binLocation: e.target.value })}
                  className={`${input} w-40`}
                />
              </label>
              <label className="flex flex-col gap-1 text-sm font-semibold">
                {t('admin.inventory.reorderPoint')}
                <input
                  type="number"
                  min={0}
                  value={draft.reorderPoint}
                  onChange={(e) => setDraft({ ...draft, reorderPoint: Number(e.target.value) })}
                  className={`${input} w-32`}
                />
              </label>
              <label className="flex flex-col gap-1 text-sm font-semibold">
                {t('admin.inventory.reorderQty')}
                <input
                  type="number"
                  min={0}
                  value={draft.reorderQty}
                  onChange={(e) => setDraft({ ...draft, reorderQty: Number(e.target.value) })}
                  className={`${input} w-32`}
                />
              </label>
              <button type="submit" disabled={busy} className={`${button} bg-ink text-white`}>
                {t('admin.inventory.save')}
              </button>
              <button
                type="button"
                onClick={() => setEditing(null)}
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
