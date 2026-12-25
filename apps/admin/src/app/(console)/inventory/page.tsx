'use client';

import { STOCK_ADJUSTMENT_REASONS, t } from '@kapda/catalog';
import type { MessageKey, StockAdjustmentReason, StockLevelView } from '@kapda/catalog';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

import { DataTable, useList } from '@/components/DataTable';
import type { Column } from '@/components/DataTable';
import {
  fetchStockAlerts,
  fetchStockLevels,
  requestAdjustment,
  saveStockSettings,
} from '@/lib/admin-api';
import { ApiError } from '@/lib/api';

const input = 'rounded-card border border-line bg-white px-3 py-2 text-base';
const button =
  'tap inline-flex items-center justify-center rounded-pill px-4 text-sm font-bold disabled:opacity-50';

type Editing = { id: string; kind: 'settings' | 'adjust' } | null;

export default function InventoryPage() {
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const params = useSearchParams();
  const [low, setLow] = useState(params.get('low') === '1');
  const [openAlerts, setOpenAlerts] = useState<number | null>(null);
  useEffect(() => {
    fetchStockAlerts('open')
      .then((items) => setOpenAlerts(items.length))
      .catch(() => setOpenAlerts(null));
  }, []);
  const list = useList(
    async () => (await fetchStockLevels({ q: search, low, pageSize: 200 })).items,
    [search, low],
  );
  const [editing, setEditing] = useState<Editing>(null);
  const [draft, setDraft] = useState({ binLocation: '', reorderPoint: 0, reorderQty: 0 });
  const [adjust, setAdjust] = useState<{
    delta: string;
    reason: StockAdjustmentReason;
    note: string;
  }>({
    delta: '',
    reason: 'damaged',
    note: '',
  });
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const fail = (err: unknown) =>
    setNotice({
      kind: 'error',
      text: t('admin.inventory.failed', {
        reason: err instanceof ApiError ? err.body.message : '',
      }),
    });

  const openSettings = (row: StockLevelView) => {
    setEditing({ id: row.variantId, kind: 'settings' });
    setDraft({
      binLocation: row.binLocation ?? '',
      reorderPoint: row.reorderPoint,
      reorderQty: row.reorderQty,
    });
    setNotice(null);
  };

  const saveSettings = async (row: StockLevelView) => {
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
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const submitAdjustment = async (row: StockLevelView) => {
    setBusy(true);
    try {
      const result = await requestAdjustment({
        variantId: row.variantId,
        delta: Number(adjust.delta),
        reason: adjust.reason,
        ...(adjust.note.trim() ? { note: adjust.note.trim() } : {}),
      });
      setEditing(null);
      setAdjust({ delta: '', reason: 'damaged', note: '' });
      setNotice({
        kind: 'ok',
        text:
          result.status === 'applied'
            ? t('admin.inventory.adjustmentApplied', { sku: row.sku, delta: result.delta })
            : t('admin.inventory.adjustmentPending', { sku: row.sku, delta: result.delta }),
      });
      if (result.status === 'applied') list.reload();
    } catch (err) {
      fail(err);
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
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold">{t('admin.inventory.title')}</h1>
          <p className="mt-1 mb-4 text-sm text-muted">{t('admin.inventory.hint')}</p>
        </div>
        <span className="inline-flex flex-wrap gap-2">
          <Link
            href="/inventory/alerts"
            className={`${button} ${openAlerts ? 'bg-coral text-white' : 'border-2 border-ink'}`}
          >
            {openAlerts
              ? t('admin.inventory.alertsBanner', { count: openAlerts })
              : t('admin.inventory.alerts')}
          </Link>
          <Link href="/inventory/adjustments" className={`${button} border-2 border-ink`}>
            {t('admin.inventory.adjustments')}
          </Link>
          <Link href="/inventory/counts" className={`${button} border-2 border-ink`}>
            {t('admin.inventory.counts')}
          </Link>
          <Link href="/inventory/suppliers" className={`${button} border-2 border-ink`}>
            {t('admin.inventory.suppliers')}
          </Link>
          <Link href="/inventory/purchase-orders" className={`${button} border-2 border-ink`}>
            {t('admin.inventory.purchaseOrders')}
          </Link>
        </span>
      </div>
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
          <span className="inline-flex gap-2">
            <button
              type="button"
              onClick={() => openSettings(r)}
              className={`${button} border-2 border-ink`}
              aria-label={`${t('admin.inventory.edit')} ${r.sku}`}
            >
              {t('admin.inventory.edit')}
            </button>
            <button
              type="button"
              onClick={() => {
                setEditing({ id: r.variantId, kind: 'adjust' });
                setNotice(null);
              }}
              className={`${button} bg-coral text-white`}
              aria-label={`${t('admin.inventory.adjust')} ${r.sku}`}
            >
              {t('admin.inventory.adjust')}
            </button>
          </span>
        )}
        expanded={(r) => {
          if (editing?.id !== r.variantId) return null;
          if (editing.kind === 'adjust') {
            return (
              <form
                className="flex flex-wrap items-end gap-3"
                aria-label={t('admin.inventory.adjustTitle', { sku: r.sku })}
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitAdjustment(r);
                }}
              >
                <label className="flex flex-col gap-1 text-sm font-semibold">
                  {t('admin.inventory.delta')}
                  <input
                    type="number"
                    required
                    step={1}
                    value={adjust.delta}
                    onChange={(e) => setAdjust({ ...adjust, delta: e.target.value })}
                    className={`${input} w-40`}
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm font-semibold">
                  {t('admin.inventory.reason')}
                  <select
                    value={adjust.reason}
                    onChange={(e) =>
                      setAdjust({ ...adjust, reason: e.target.value as StockAdjustmentReason })
                    }
                    className={input}
                  >
                    {STOCK_ADJUSTMENT_REASONS.map((reason) => (
                      <option key={reason} value={reason}>
                        {t(`admin.inventory.reason.${reason}` as MessageKey)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
                  {t('admin.inventory.note')}
                  <input
                    value={adjust.note}
                    maxLength={500}
                    onChange={(e) => setAdjust({ ...adjust, note: e.target.value })}
                    className={input}
                  />
                </label>
                <button
                  type="submit"
                  disabled={busy || adjust.delta === '' || Number(adjust.delta) === 0}
                  className={`${button} bg-ink text-white`}
                >
                  {t('admin.inventory.submitAdjustment')}
                </button>
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className={`${button} border-2 border-ink`}
                >
                  {t('admin.inventory.cancel')}
                </button>
              </form>
            );
          }
          return (
            <form
              className="flex flex-wrap items-end gap-3"
              aria-label={`${t('admin.inventory.edit')} ${r.sku}`}
              onSubmit={(e) => {
                e.preventDefault();
                void saveSettings(r);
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
          );
        }}
      />
    </section>
  );
}
