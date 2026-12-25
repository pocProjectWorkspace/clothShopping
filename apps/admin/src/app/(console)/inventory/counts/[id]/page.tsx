'use client';

import { t } from '@kapda/catalog';
import type { CategoryView, MessageKey, StockCountView } from '@kapda/catalog';
import Link from 'next/link';
import { use, useEffect, useState } from 'react';

import {
  approveStockCount,
  cancelStockCount,
  fetchCategories,
  fetchStockCount,
  saveStockCountLines,
  submitStockCount,
} from '@/lib/admin-api';
import { ApiError } from '@/lib/api';
import { useSessionStore } from '@/store/session';
import { describeScope } from '@/lib/stock-counts';

const button =
  'tap inline-flex items-center justify-center rounded-pill px-4 text-sm font-bold disabled:opacity-50';

/** Runs one count: large inputs so it works on a tablet in the aisle. */
export default function StockCountPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const me = useSessionStore((s) => s.user);
  const isAdmin = me?.roles.includes('admin') ?? false;
  const [count, setCount] = useState<StockCountView | null>(null);
  const [categories, setCategories] = useState<CategoryView[]>([]);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [uncountedAsExpected, setUncountedAsExpected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const load = (c: StockCountView) => {
    setCount(c);
    setDraft(
      Object.fromEntries(
        c.lines.map((l) => [l.variantId, l.counted === null ? '' : String(l.counted)]),
      ),
    );
  };

  useEffect(() => {
    fetchStockCount(id)
      .then(load)
      .catch(() => setCount(null));
    fetchCategories()
      .then(setCategories)
      .catch(() => setCategories([]));
  }, [id]);

  const run = async (action: () => Promise<StockCountView>, okText: string) => {
    setBusy(true);
    setNotice(null);
    try {
      load(await action());
      setNotice({ kind: 'ok', text: okText });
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

  if (!count) return <p className="text-sm text-muted">{t('admin.table.loading')}</p>;

  const changed = count.lines
    .filter((l) => draft[l.variantId] !== '' && Number(draft[l.variantId]) !== l.counted)
    .map((l) => ({ variantId: l.variantId, counted: Number(draft[l.variantId]) }));
  const isOpen = count.status === 'open';
  const canApprove =
    isAdmin &&
    count.status === 'submitted' &&
    count.createdBy !== me?.id &&
    count.submittedBy !== me?.id &&
    !count.lines.some((l) => l.countedBy === me?.id);

  return (
    <section>
      <p className="text-sm">
        <Link href="/inventory/counts" className="underline">
          {t('admin.inventory.counts')}
        </Link>
      </p>
      <h1 className="text-xl font-extrabold">
        {t('admin.inventory.countTitle', {
          scope: describeScope(count.scope, categories).toLowerCase(),
        })}
      </h1>
      <p className="mt-1 mb-4 text-sm text-muted">
        {t(`admin.inventory.countStatus.${count.status}` as MessageKey)} ·{' '}
        {t('admin.inventory.countLines', { counted: count.countedLines, lines: count.lineCount })} ·{' '}
        {t('admin.inventory.countDifferences', { differences: count.differences })}
      </p>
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
      <form
        aria-label={t('admin.inventory.counted')}
        onSubmit={(e) => {
          e.preventDefault();
          if (changed.length > 0) {
            void run(() => saveStockCountLines(id, changed), t('admin.inventory.countsSaved'));
          }
        }}
      >
        <ul className="divide-y divide-line rounded-card border border-line bg-white">
          {count.lines.map((l) => (
            <li key={l.variantId} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-56 flex-1">
                <p className="font-semibold">{l.productTitle}</p>
                <p className="text-sm text-muted">
                  {l.sku} · {l.size} · {l.colour}
                  {l.binLocation ? ` · ${l.binLocation}` : ''}
                </p>
              </div>
              <p className="w-24 text-right text-sm">
                <span className="block text-muted">{t('admin.inventory.expected')}</span>
                <span className="font-semibold">{l.expected}</span>
              </p>
              <label className="flex flex-col text-sm text-muted">
                {t('admin.inventory.counted')}
                <input
                  type="number"
                  min={0}
                  inputMode="numeric"
                  aria-label={`${t('admin.inventory.counted')} ${l.sku}`}
                  disabled={!isOpen}
                  value={draft[l.variantId] ?? ''}
                  onChange={(e) => setDraft({ ...draft, [l.variantId]: e.target.value })}
                  className="h-12 w-28 rounded-card border border-line bg-white px-3 text-lg font-bold text-ink"
                />
              </label>
              <p className="w-24 text-right text-sm">
                <span className="block text-muted">{t('admin.inventory.difference')}</span>
                <span className={`font-semibold ${l.difference ? 'text-coral' : ''}`}>
                  {l.difference === null
                    ? '—'
                    : l.difference > 0
                      ? `+${l.difference}`
                      : l.difference}
                </span>
              </p>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {isOpen && (
            <>
              <button
                type="submit"
                disabled={busy || changed.length === 0}
                className={`${button} bg-ink text-white`}
              >
                {t('admin.inventory.saveCounts')}
              </button>
              <label className="flex items-center gap-2 text-sm font-semibold">
                <input
                  type="checkbox"
                  checked={uncountedAsExpected}
                  onChange={(e) => setUncountedAsExpected(e.target.checked)}
                  className="size-4 accent-coral"
                />
                {t('admin.inventory.submitUncounted')}
              </label>
              <button
                type="button"
                disabled={busy || changed.length > 0 || count.countedLines === 0}
                onClick={() =>
                  void run(
                    () => submitStockCount(id, uncountedAsExpected),
                    t('admin.inventory.countSubmitted'),
                  )
                }
                className={`${button} bg-coral text-white`}
              >
                {t('admin.inventory.submitCount')}
              </button>
            </>
          )}
          {canApprove && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(() => approveStockCount(id), t('admin.inventory.countApproved'))
              }
              className={`${button} bg-coral text-white`}
            >
              {t('admin.inventory.approveCount')}
            </button>
          )}
          {(isOpen || count.status === 'submitted') && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(() => cancelStockCount(id), t('admin.inventory.countCancelled'))
              }
              className={`${button} border-2 border-ink`}
            >
              {t('admin.inventory.cancelCount')}
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
