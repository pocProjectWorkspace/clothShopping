'use client';

import { formatMoney, t } from '@kapda/catalog';
import type { RefundReportView } from '@kapda/catalog';
import { useEffect, useState } from 'react';

import { fetchRefundReport } from '@/lib/admin-api';

const day = (d: Date) => d.toISOString().slice(0, 10);

export default function ReportsPage() {
  const [from, setFrom] = useState(day(new Date(Date.now() - 30 * 86_400_000)));
  const [to, setTo] = useState(day(new Date()));
  const [query, setQuery] = useState({ from, to });
  const [report, setReport] = useState<RefundReportView | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');

  // Runs on mount and when the staff member presses Run; editing the dates alone does not refetch.
  useEffect(() => {
    let cancelled = false;
    setState('loading');
    fetchRefundReport(query.from, query.to)
      .then((r) => {
        if (cancelled) return;
        setReport(r);
        setState('ready');
      })
      .catch(() => !cancelled && setState('error'));
    return () => {
      cancelled = true;
    };
  }, [query]);

  const rows = (
    totals: Record<string, { count: number; amount: number }>,
    currency: RefundReportView['currency'],
  ) =>
    Object.entries(totals).map(([key, v]) => (
      <tr key={key} className="border-t border-line">
        <td className="px-4 py-2 font-semibold">{key}</td>
        <td className="px-4 py-2 text-right">{v.count}</td>
        <td className="px-4 py-2 text-right">{formatMoney(v.amount, currency)}</td>
      </tr>
    ));

  return (
    <section>
      <h1 className="text-xl font-extrabold">{t('admin.reports.title')}</h1>
      <h2 className="mt-4 text-base font-bold">{t('admin.reports.refunds')}</h2>
      <form
        className="my-3 flex flex-wrap items-end gap-3 text-sm"
        onSubmit={(e) => {
          e.preventDefault();
          setQuery({ from, to });
        }}
      >
        <label className="flex flex-col gap-1 font-semibold">
          {t('admin.reports.from')}
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="rounded-card border border-line bg-white px-3 py-2"
          />
        </label>
        <label className="flex flex-col gap-1 font-semibold">
          {t('admin.reports.to')}
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="rounded-card border border-line bg-white px-3 py-2"
          />
        </label>
        <button
          type="submit"
          className="tap inline-flex items-center justify-center rounded-pill bg-coral px-5 font-bold text-white"
        >
          {t('admin.reports.run')}
        </button>
      </form>
      {state === 'loading' && (
        <p className="text-sm text-muted" aria-busy>
          {t('admin.table.loading')}
        </p>
      )}
      {state === 'error' && (
        <p role="alert" className="text-sm font-semibold text-coral">
          {t('admin.table.error')}
        </p>
      )}
      {state === 'ready' && report && (
        <div className="grid gap-4 md:grid-cols-2">
          {(['byStatus', 'byMethod'] as const).map((group) => (
            <table
              key={group}
              className="w-full rounded-card border border-line bg-white text-sm"
              data-testid={`report-${group}`}
            >
              <thead className="bg-cream text-left text-xs tracking-wide text-muted uppercase">
                <tr>
                  <th className="px-4 py-2">{t(`admin.reports.${group}`)}</th>
                  <th className="px-4 py-2 text-right">{t('admin.reports.count')}</th>
                  <th className="px-4 py-2 text-right">{t('admin.reports.amount')}</th>
                </tr>
              </thead>
              <tbody>
                {rows(group === 'byStatus' ? report.totals : report.byMethod, report.currency)}
              </tbody>
            </table>
          ))}
        </div>
      )}
    </section>
  );
}
