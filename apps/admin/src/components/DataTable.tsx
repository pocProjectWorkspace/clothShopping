'use client';

import { t } from '@kapda/catalog';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

export interface Column<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  /** Present when the column can be sorted. */
  sort?: (a: T, b: T) => number;
  align?: 'left' | 'right';
}

export type TableState = 'loading' | 'error' | 'ready';

/**
 * The console's list view: sortable columns, client-side paging, a row action slot, and
 * loading, error and empty states. Lists on the API are small enough to page in the browser;
 * server paging arrives with the product and order lists in T5.2 and T5.8.
 */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  state,
  emptyHint,
  onRetry,
  actions,
  pageSize = 25,
  expanded,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  state: TableState;
  emptyHint: string;
  onRetry?: () => void;
  actions?: (row: T) => ReactNode;
  pageSize?: number;
  /** Extra content under a row, e.g. an inline form. */
  expanded?: (row: T) => ReactNode;
}) {
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [page, setPage] = useState(0);

  const sorted = useMemo(() => {
    if (!sort) return rows;
    const column = columns.find((c) => c.key === sort.key);
    if (!column?.sort) return rows;
    return [...rows].sort((a, b) => column.sort!(a, b) * sort.dir);
  }, [rows, sort, columns]);
  const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const current = Math.min(page, pages - 1);
  const visible = sorted.slice(current * pageSize, (current + 1) * pageSize);

  if (state === 'loading') {
    return (
      <p className="p-6 text-sm text-muted" aria-busy>
        {t('admin.table.loading')}
      </p>
    );
  }
  if (state === 'error') {
    return (
      <div role="alert" className="rounded-card border border-line bg-white p-6 text-sm">
        <p className="font-semibold">{t('admin.table.error')}</p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="tap mt-3 inline-flex items-center justify-center rounded-pill border-2 border-ink px-4 font-bold"
          >
            {t('admin.table.retry')}
          </button>
        )}
      </div>
    );
  }
  if (rows.length === 0) {
    return (
      <div className="rounded-card border border-line bg-white p-6 text-sm">
        <p className="font-semibold">{t('admin.table.empty')}</p>
        <p className="mt-1 text-muted">{emptyHint}</p>
      </div>
    );
  }
  return (
    <div className="overflow-x-auto rounded-card border border-line bg-white">
      <table className="w-full text-sm">
        <thead className="bg-cream text-left text-xs tracking-wide text-muted uppercase">
          <tr>
            {columns.map((c) => {
              const active = sort?.key === c.key;
              return (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={active ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}
                  className={`px-4 py-3 font-semibold ${c.align === 'right' ? 'text-right' : ''}`}
                >
                  {c.sort ? (
                    <button
                      type="button"
                      aria-label={t('admin.table.sortBy', { column: c.header })}
                      onClick={() =>
                        setSort(
                          active && sort.dir === 1
                            ? { key: c.key, dir: -1 }
                            : { key: c.key, dir: 1 },
                        )
                      }
                      className="inline-flex items-center gap-1 uppercase"
                    >
                      {c.header}
                      <span aria-hidden>{active ? (sort.dir === 1 ? '↑' : '↓') : '↕'}</span>
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              );
            })}
            {actions && (
              <th scope="col" className="px-4 py-3 text-right font-semibold">
                {t('admin.table.actions')}
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {visible.map((row) => {
            const extra = expanded?.(row);
            return [
              <tr key={rowKey(row)} className="border-t border-line">
                {columns.map((c) => (
                  <td
                    key={c.key}
                    className={`px-4 py-3 ${c.align === 'right' ? 'text-right' : ''}`}
                  >
                    {c.render(row)}
                  </td>
                ))}
                {actions && (
                  <td className="px-4 py-2 text-right whitespace-nowrap">{actions(row)}</td>
                )}
              </tr>,
              extra ? (
                <tr key={`${rowKey(row)}-x`} className="bg-cream/60">
                  <td colSpan={columns.length + (actions ? 1 : 0)} className="px-4 py-3">
                    {extra}
                  </td>
                </tr>
              ) : null,
            ];
          })}
        </tbody>
      </table>
      {pages > 1 && (
        <nav className="flex items-center justify-between border-t border-line px-4 py-2 text-sm">
          <button
            type="button"
            disabled={current === 0}
            onClick={() => setPage(current - 1)}
            className="tap font-semibold disabled:opacity-40"
          >
            {t('admin.table.previous')}
          </button>
          <span className="text-muted">{t('admin.table.page', { page: current + 1, pages })}</span>
          <button
            type="button"
            disabled={current >= pages - 1}
            onClick={() => setPage(current + 1)}
            className="tap font-semibold disabled:opacity-40"
          >
            {t('admin.table.next')}
          </button>
        </nav>
      )}
    </div>
  );
}

/** Pill filter row. `value` of '' means all. */
export function FilterChips({
  options,
  value,
  onChange,
}: {
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div role="radiogroup" className="mb-4 flex flex-wrap gap-2">
      {[{ value: '', label: t('admin.filter.all') }, ...options].map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`tap rounded-pill border-2 px-4 text-sm font-semibold ${
            value === o.value ? 'border-coral bg-coral-soft text-coral' : 'border-line bg-white'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Loads a list once per `deps` change and exposes the table state. */
export function useList<T>(load: () => Promise<T[]>, deps: readonly unknown[]) {
  const [rows, setRows] = useState<T[]>([]);
  const [state, setState] = useState<TableState>('loading');
  const [tick, setTick] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;
  const key = JSON.stringify(deps);
  useEffect(() => {
    setState('loading');
    let cancelled = false;
    loadRef
      .current()
      .then((items) => {
        if (cancelled) return;
        setRows(items);
        setState('ready');
      })
      .catch(() => !cancelled && setState('error'));
    return () => {
      cancelled = true;
    };
  }, [key, tick]);
  return { rows, state, reload: () => setTick((n) => n + 1), setRows };
}

export const formatDateTime = (iso: string) =>
  new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
export const formatDay = (iso: string) =>
  new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(new Date(iso));
