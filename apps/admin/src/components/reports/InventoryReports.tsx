'use client';

import { formatMoney, t } from '@kapda/catalog';
import type {
  AgeingReportView,
  MovementsReportView,
  SellThroughReportView,
  SlowMoversReportView,
  StockReportView,
} from '@kapda/catalog';
import { useEffect, useState } from 'react';

import { formatDateTime } from '@/components/DataTable';
import {
  fetchAgeingReport,
  fetchMovementsReport,
  fetchSellThroughReport,
  fetchSlowMoversReport,
  fetchStockReport,
} from '@/lib/admin-api';

const MOVEMENT_TYPES = [
  'receipt',
  'reserve',
  'release',
  'sale',
  'return_restock',
  'return_writeoff',
  'adjustment',
  'count',
  'transfer_out',
  'transfer_in',
];
const input = 'rounded-card border border-line bg-white px-3 py-2';
const run =
  'tap inline-flex items-center justify-center rounded-pill bg-coral px-5 font-bold text-white';
const table = 'w-full rounded-card border border-line bg-white text-sm';
const head = 'bg-cream text-left text-xs tracking-wide text-muted uppercase';
const day = (d: Date) => d.toISOString().slice(0, 10);

/** Loads a report once per query; the dates only apply when the staff member presses Run. */
function useReport<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  useEffect(() => {
    let cancelled = false;
    setState('loading');
    load()
      .then((r) => {
        if (cancelled) return;
        setData(r);
        setState('ready');
      })
      .catch(() => !cancelled && setState('error'));
    return () => {
      cancelled = true;
    };
  }, deps);
  return { data, state };
}

function Status({ state }: { state: 'loading' | 'ready' | 'error' }) {
  if (state === 'loading')
    return (
      <p className="text-sm text-muted" aria-busy>
        {t('admin.table.loading')}
      </p>
    );
  if (state === 'error')
    return (
      <p role="alert" className="text-sm font-semibold text-coral">
        {t('admin.table.error')}
      </p>
    );
  return null;
}

function RangeForm({
  from,
  to,
  onChange,
  onRun,
  children,
}: {
  from: string;
  to: string;
  onChange: (next: { from: string; to: string }) => void;
  onRun: () => void;
  children?: React.ReactNode;
}) {
  return (
    <form
      className="my-3 flex flex-wrap items-end gap-3 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        onRun();
      }}
    >
      <label className="flex flex-col gap-1 font-semibold">
        {t('admin.reports.from')}
        <input
          type="date"
          value={from}
          onChange={(e) => onChange({ from: e.target.value, to })}
          className={input}
        />
      </label>
      <label className="flex flex-col gap-1 font-semibold">
        {t('admin.reports.to')}
        <input
          type="date"
          value={to}
          onChange={(e) => onChange({ from, to: e.target.value })}
          className={input}
        />
      </label>
      {children}
      <button type="submit" className={run}>
        {t('admin.reports.run')}
      </button>
    </form>
  );
}

export function StockReport() {
  const { data, state } = useReport<StockReportView>(fetchStockReport, []);
  return (
    <section>
      <p className="my-3 text-sm text-muted">{t('admin.reports.stockHint')}</p>
      <Status state={state} />
      {data && (
        <table className={table} data-testid="report-stock">
          <thead className={head}>
            <tr>
              <th className="px-4 py-2">{t('admin.reports.category')}</th>
              <th className="px-4 py-2 text-right">{t('admin.reports.skus')}</th>
              <th className="px-4 py-2 text-right">{t('admin.reports.onHand')}</th>
              <th className="px-4 py-2 text-right">{t('admin.reports.reserved')}</th>
              <th className="px-4 py-2 text-right">{t('admin.reports.value')}</th>
            </tr>
          </thead>
          <tbody>
            {data.byCategory.map((c) => (
              <tr key={c.categoryId ?? 'none'} className="border-t border-line">
                <td className="px-4 py-2 font-semibold">{c.name}</td>
                <td className="px-4 py-2 text-right">{c.skus}</td>
                <td className="px-4 py-2 text-right">{c.onHand}</td>
                <td className="px-4 py-2 text-right">{c.reserved}</td>
                <td className="px-4 py-2 text-right">{formatMoney(c.value, data.currency)}</td>
              </tr>
            ))}
            <tr className="border-t-2 border-ink font-bold">
              <td className="px-4 py-2">{t('admin.reports.total')}</td>
              <td className="px-4 py-2 text-right">{data.totals.skus}</td>
              <td className="px-4 py-2 text-right">{data.totals.onHand}</td>
              <td className="px-4 py-2 text-right">{data.totals.reserved}</td>
              <td className="px-4 py-2 text-right">
                {formatMoney(data.totals.value, data.currency)}
              </td>
            </tr>
          </tbody>
        </table>
      )}
    </section>
  );
}

export function MovementsReport() {
  const [from, setFrom] = useState(day(new Date(Date.now() - 30 * 86_400_000)));
  const [to, setTo] = useState(day(new Date()));
  const [type, setType] = useState('');
  const [query, setQuery] = useState({ from, to, type });
  const { data, state } = useReport<MovementsReportView>(
    () => fetchMovementsReport(query.from, query.to, query.type),
    [query],
  );
  return (
    <section>
      <p className="my-3 text-sm text-muted">{t('admin.reports.movementsHint')}</p>
      <RangeForm
        from={from}
        to={to}
        onChange={(n) => {
          setFrom(n.from);
          setTo(n.to);
        }}
        onRun={() => setQuery({ from, to, type })}
      >
        <label className="flex flex-col gap-1 font-semibold">
          {t('admin.reports.type')}
          <select value={type} onChange={(e) => setType(e.target.value)} className={input}>
            <option value="">{t('admin.reports.allTypes')}</option>
            {MOVEMENT_TYPES.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
      </RangeForm>
      <Status state={state} />
      {data && (
        <div className="grid gap-4 md:grid-cols-2">
          <table className={table} data-testid="report-movements-type">
            <thead className={head}>
              <tr>
                <th className="px-4 py-2">{t('admin.reports.type')}</th>
                <th className="px-4 py-2 text-right">{t('admin.reports.count')}</th>
                <th className="px-4 py-2 text-right">{t('admin.reports.units')}</th>
                <th className="px-4 py-2 text-right">{t('admin.reports.value')}</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(data.byType).map(([k, v]) => (
                <tr key={k} className="border-t border-line">
                  <td className="px-4 py-2 font-semibold">{k}</td>
                  <td className="px-4 py-2 text-right">{v.count}</td>
                  <td className="px-4 py-2 text-right">{v.units}</td>
                  <td className="px-4 py-2 text-right">{formatMoney(v.value, data.currency)}</td>
                </tr>
              ))}
              {Object.keys(data.byType).length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-3 text-muted">
                    {t('admin.reports.empty')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          <table className={table} data-testid="report-movements-day">
            <thead className={head}>
              <tr>
                <th className="px-4 py-2">{t('admin.reports.day')}</th>
                <th className="px-4 py-2">{t('admin.reports.type')}</th>
                <th className="px-4 py-2 text-right">{t('admin.reports.units')}</th>
                <th className="px-4 py-2 text-right">{t('admin.reports.value')}</th>
              </tr>
            </thead>
            <tbody>
              {data.byDay.map((d) => (
                <tr key={`${d.day}-${d.type}`} className="border-t border-line">
                  <td className="px-4 py-2">{d.day}</td>
                  <td className="px-4 py-2">{d.type}</td>
                  <td className="px-4 py-2 text-right">{d.units}</td>
                  <td className="px-4 py-2 text-right">{formatMoney(d.value, data.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function SlowMoversReport() {
  const [days, setDays] = useState(60);
  const [query, setQuery] = useState(60);
  const { data, state } = useReport<SlowMoversReportView>(
    () => fetchSlowMoversReport(query),
    [query],
  );
  return (
    <section>
      <p className="my-3 text-sm text-muted">{t('admin.reports.slowMoversHint')}</p>
      <form
        className="my-3 flex flex-wrap items-end gap-3 text-sm"
        onSubmit={(e) => {
          e.preventDefault();
          setQuery(days);
        }}
      >
        <label className="flex flex-col gap-1 font-semibold">
          {t('admin.reports.days')}
          <input
            type="number"
            min={1}
            max={730}
            value={days}
            onChange={(e) => setDays(Math.max(1, Number(e.target.value) || 1))}
            className={`${input} w-32`}
          />
        </label>
        <button type="submit" className={run}>
          {t('admin.reports.run')}
        </button>
      </form>
      <Status state={state} />
      {data && (
        <table className={table} data-testid="report-slow-movers">
          <thead className={head}>
            <tr>
              <th className="px-4 py-2">{t('admin.reports.product')}</th>
              <th className="px-4 py-2">{t('admin.inventory.sku')}</th>
              <th className="px-4 py-2 text-right">{t('admin.reports.onHand')}</th>
              <th className="px-4 py-2 text-right">{t('admin.reports.value')}</th>
              <th className="px-4 py-2">{t('admin.reports.lastSale')}</th>
              <th className="px-4 py-2">{t('admin.reports.lastReceipt')}</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((i) => (
              <tr key={i.variantId} className="border-t border-line">
                <td className="px-4 py-2 font-semibold">{i.productTitle}</td>
                <td className="px-4 py-2">
                  {i.sku} · {i.size} · {i.colour}
                </td>
                <td className="px-4 py-2 text-right">{i.onHand}</td>
                <td className="px-4 py-2 text-right">{formatMoney(i.value, data.currency)}</td>
                <td className="px-4 py-2">
                  {i.lastSaleAt ? formatDateTime(i.lastSaleAt) : t('admin.reports.never')}
                </td>
                <td className="px-4 py-2">
                  {i.lastReceiptAt ? formatDateTime(i.lastReceiptAt) : t('admin.reports.never')}
                </td>
              </tr>
            ))}
            {data.items.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-3 text-muted">
                  {t('admin.reports.empty')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )}
    </section>
  );
}

export function SellThroughReport() {
  const [from, setFrom] = useState(day(new Date(Date.now() - 30 * 86_400_000)));
  const [to, setTo] = useState(day(new Date()));
  const [query, setQuery] = useState({ from, to });
  const { data, state } = useReport<SellThroughReportView>(
    () => fetchSellThroughReport(query.from, query.to),
    [query],
  );
  const pct = (bp: number) => `${(bp / 100).toFixed(1)}%`;
  return (
    <section>
      <p className="my-3 text-sm text-muted">{t('admin.reports.sellThroughHint')}</p>
      <RangeForm
        from={from}
        to={to}
        onChange={(n) => {
          setFrom(n.from);
          setTo(n.to);
        }}
        onRun={() => setQuery({ from, to })}
      />
      <Status state={state} />
      {data && (
        <table className={table} data-testid="report-sell-through">
          <thead className={head}>
            <tr>
              <th className="px-4 py-2">{t('admin.reports.product')}</th>
              <th className="px-4 py-2 text-right">{t('admin.reports.sold')}</th>
              <th className="px-4 py-2 text-right">{t('admin.reports.onHand')}</th>
              <th className="px-4 py-2 text-right">{t('admin.reports.sellThrough')}</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((i) => (
              <tr key={i.productId} className="border-t border-line">
                <td className="px-4 py-2 font-semibold">{i.title}</td>
                <td className="px-4 py-2 text-right">{i.sold}</td>
                <td className="px-4 py-2 text-right">{i.onHand}</td>
                <td className="px-4 py-2 text-right">{pct(i.sellThroughBp)}</td>
              </tr>
            ))}
            <tr className="border-t-2 border-ink font-bold">
              <td className="px-4 py-2">{t('admin.reports.total')}</td>
              <td className="px-4 py-2 text-right">{data.totals.sold}</td>
              <td className="px-4 py-2 text-right">{data.totals.onHand}</td>
              <td className="px-4 py-2 text-right">{pct(data.totals.sellThroughBp)}</td>
            </tr>
          </tbody>
        </table>
      )}
    </section>
  );
}

export function AgeingReport() {
  const { data, state } = useReport<AgeingReportView>(fetchAgeingReport, []);
  return (
    <section>
      <p className="my-3 text-sm text-muted">{t('admin.reports.ageingHint')}</p>
      <Status state={state} />
      {data && (
        <div className="grid gap-4 md:grid-cols-2">
          <table className={table} data-testid="report-ageing-buckets">
            <thead className={head}>
              <tr>
                <th className="px-4 py-2">{t('admin.reports.age')}</th>
                <th className="px-4 py-2 text-right">{t('admin.reports.skus')}</th>
                <th className="px-4 py-2 text-right">{t('admin.reports.onHand')}</th>
                <th className="px-4 py-2 text-right">{t('admin.reports.value')}</th>
              </tr>
            </thead>
            <tbody>
              {data.buckets.map((b) => (
                <tr key={b.label} className="border-t border-line">
                  <td className="px-4 py-2 font-semibold">
                    {t('admin.reports.ageDays', { days: b.label })}
                  </td>
                  <td className="px-4 py-2 text-right">{b.skus}</td>
                  <td className="px-4 py-2 text-right">{b.onHand}</td>
                  <td className="px-4 py-2 text-right">{formatMoney(b.value, data.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <table className={table} data-testid="report-ageing-items">
            <thead className={head}>
              <tr>
                <th className="px-4 py-2">{t('admin.reports.product')}</th>
                <th className="px-4 py-2">{t('admin.inventory.sku')}</th>
                <th className="px-4 py-2 text-right">{t('admin.reports.onHand')}</th>
                <th className="px-4 py-2 text-right">{t('admin.reports.value')}</th>
                <th className="px-4 py-2 text-right">{t('admin.reports.age')}</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((i) => (
                <tr key={i.variantId} className="border-t border-line">
                  <td className="px-4 py-2 font-semibold">{i.productTitle}</td>
                  <td className="px-4 py-2">{i.sku}</td>
                  <td className="px-4 py-2 text-right">{i.onHand}</td>
                  <td className="px-4 py-2 text-right">{formatMoney(i.value, data.currency)}</td>
                  <td className="px-4 py-2 text-right">
                    {i.lastReceiptAt
                      ? t('admin.reports.ageDays', { days: i.ageDays })
                      : t('admin.reports.never')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
