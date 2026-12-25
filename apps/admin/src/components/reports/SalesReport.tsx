'use client';

import { formatMoney, t } from '@kapda/catalog';
import type { SalesReportView } from '@kapda/catalog';
import { useEffect, useState } from 'react';

import { fetchSalesCsv, fetchSalesReport } from '@/lib/admin-api';

const input = 'rounded-card border border-line bg-white px-3 py-2';
const button =
  'tap inline-flex items-center justify-center rounded-pill px-5 font-bold disabled:opacity-50';
const table = 'w-full rounded-card border border-line bg-white text-sm';
const head = 'bg-cream text-left text-xs tracking-wide text-muted uppercase';
const day = (d: Date) => d.toISOString().slice(0, 10);

/** Orders, units and money for a window, by day, status, payment method and product (ADM-3). */
export function SalesReport() {
  const [from, setFrom] = useState(day(new Date(Date.now() - 30 * 86_400_000)));
  const [to, setTo] = useState(day(new Date()));
  const [query, setQuery] = useState({ from, to });
  const [data, setData] = useState<SalesReportView | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setState('loading');
    fetchSalesReport(query.from, query.to)
      .then((r) => {
        if (cancelled) return;
        setData(r);
        setState('ready');
      })
      .catch(() => !cancelled && setState('error'));
    return () => {
      cancelled = true;
    };
  }, [query]);

  const download = async () => {
    setDownloading(true);
    try {
      const csv = await fetchSalesCsv(query.from, query.to);
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `sales-${query.from}_${query.to}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setDownloading(false);
    }
  };

  const money = (n: number) => (data ? formatMoney(n, data.currency) : '');

  return (
    <section>
      <p className="my-3 text-sm text-muted">{t('admin.reports.salesHint')}</p>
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
            className={input}
          />
        </label>
        <label className="flex flex-col gap-1 font-semibold">
          {t('admin.reports.to')}
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={input} />
        </label>
        <button type="submit" className={`${button} bg-coral text-white`}>
          {t('admin.reports.run')}
        </button>
        <button
          type="button"
          disabled={downloading || state !== 'ready'}
          onClick={() => void download()}
          className={`${button} border-2 border-ink`}
        >
          {t('admin.reports.downloadCsv')}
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
      {state === 'ready' && data && (
        <div className="flex flex-col gap-4">
          <dl
            className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6"
            data-testid="report-sales-totals"
          >
            {(
              [
                [t('admin.reports.orders'), String(data.totals.orders)],
                [t('admin.reports.units'), String(data.totals.units)],
                [t('admin.reports.revenue'), money(data.totals.revenue)],
                [t('admin.reports.discounts'), money(data.totals.discounts)],
                [t('admin.reports.tax'), money(data.totals.tax)],
                [
                  t('admin.reports.cancelled'),
                  `${data.totals.cancelled.orders} · ${money(data.totals.cancelled.amount)}`,
                ],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="rounded-card border border-line bg-white px-4 py-3">
                <dt className="text-xs tracking-wide text-muted uppercase">{label}</dt>
                <dd className="text-lg font-extrabold">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="grid gap-4 md:grid-cols-2">
            <table className={table} data-testid="report-sales-method">
              <thead className={head}>
                <tr>
                  <th className="px-4 py-2">{t('admin.reports.byPaymentMethod')}</th>
                  <th className="px-4 py-2 text-right">{t('admin.reports.orders')}</th>
                  <th className="px-4 py-2 text-right">{t('admin.reports.revenue')}</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(data.byPaymentMethod).map(([k, v]) => (
                  <tr key={k} className="border-t border-line">
                    <td className="px-4 py-2 font-semibold">{k}</td>
                    <td className="px-4 py-2 text-right">{v.orders}</td>
                    <td className="px-4 py-2 text-right">{money(v.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <table className={table} data-testid="report-sales-status">
              <thead className={head}>
                <tr>
                  <th className="px-4 py-2">{t('admin.reports.byStatus')}</th>
                  <th className="px-4 py-2 text-right">{t('admin.reports.orders')}</th>
                  <th className="px-4 py-2 text-right">{t('admin.reports.revenue')}</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(data.byStatus).map(([k, v]) => (
                  <tr key={k} className="border-t border-line">
                    <td className="px-4 py-2 font-semibold">{k}</td>
                    <td className="px-4 py-2 text-right">{v.orders}</td>
                    <td className="px-4 py-2 text-right">{money(v.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <table className={table} data-testid="report-sales-products">
              <thead className={head}>
                <tr>
                  <th className="px-4 py-2">{t('admin.reports.topProducts')}</th>
                  <th className="px-4 py-2 text-right">{t('admin.reports.units')}</th>
                  <th className="px-4 py-2 text-right">{t('admin.reports.revenue')}</th>
                </tr>
              </thead>
              <tbody>
                {data.topProducts.map((p) => (
                  <tr key={p.productId} className="border-t border-line">
                    <td className="px-4 py-2 font-semibold">{p.title}</td>
                    <td className="px-4 py-2 text-right">{p.units}</td>
                    <td className="px-4 py-2 text-right">{money(p.revenue)}</td>
                  </tr>
                ))}
                {data.topProducts.length === 0 && (
                  <tr>
                    <td colSpan={3} className="px-4 py-3 text-muted">
                      {t('admin.reports.empty')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            <table className={table} data-testid="report-sales-returns">
              <thead className={head}>
                <tr>
                  <th className="px-4 py-2">{t('admin.reports.returnsAndRefunds')}</th>
                  <th className="px-4 py-2 text-right">{t('admin.reports.count')}</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-t border-line">
                  <td className="px-4 py-2 font-semibold">{t('admin.reports.returnsRequested')}</td>
                  <td className="px-4 py-2 text-right">
                    {data.returns.requested +
                      data.returns.approved +
                      data.returns.received +
                      data.returns.refunded +
                      data.returns.rejected}
                  </td>
                </tr>
                <tr className="border-t border-line">
                  <td className="px-4 py-2 font-semibold">{t('admin.reports.returnsRefunded')}</td>
                  <td className="px-4 py-2 text-right">{data.returns.refunded}</td>
                </tr>
                <tr className="border-t border-line">
                  <td className="px-4 py-2 font-semibold">{t('admin.reports.returnsRejected')}</td>
                  <td className="px-4 py-2 text-right">{data.returns.rejected}</td>
                </tr>
                <tr className="border-t border-line">
                  <td className="px-4 py-2 font-semibold">{t('admin.reports.refundsIssued')}</td>
                  <td className="px-4 py-2 text-right">
                    {data.refunds.count} · {money(data.refunds.amount)}
                  </td>
                </tr>
                <tr className="border-t border-line">
                  <td className="px-4 py-2 font-semibold">{t('admin.reports.refundsPaid')}</td>
                  <td className="px-4 py-2 text-right">{money(data.refunds.refundedAmount)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <table className={table} data-testid="report-sales-day">
            <thead className={head}>
              <tr>
                <th className="px-4 py-2">{t('admin.reports.day')}</th>
                <th className="px-4 py-2 text-right">{t('admin.reports.orders')}</th>
                <th className="px-4 py-2 text-right">{t('admin.reports.units')}</th>
                <th className="px-4 py-2 text-right">{t('admin.reports.revenue')}</th>
                <th className="px-4 py-2 text-right">{t('admin.reports.discounts')}</th>
                <th className="px-4 py-2 text-right">{t('admin.reports.delivery')}</th>
                <th className="px-4 py-2 text-right">{t('admin.reports.tax')}</th>
                <th className="px-4 py-2 text-right">{t('admin.reports.cancelled')}</th>
              </tr>
            </thead>
            <tbody>
              {data.byDay.map((d) => (
                <tr key={d.day} className="border-t border-line">
                  <td className="px-4 py-2">{d.day}</td>
                  <td className="px-4 py-2 text-right">{d.orders}</td>
                  <td className="px-4 py-2 text-right">{d.units}</td>
                  <td className="px-4 py-2 text-right">{money(d.revenue)}</td>
                  <td className="px-4 py-2 text-right">{money(d.discounts)}</td>
                  <td className="px-4 py-2 text-right">{money(d.delivery)}</td>
                  <td className="px-4 py-2 text-right">{money(d.tax)}</td>
                  <td className="px-4 py-2 text-right">
                    {d.cancelledOrders} · {money(d.cancelledAmount)}
                  </td>
                </tr>
              ))}
              {data.byDay.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-3 text-muted">
                    {t('admin.reports.empty')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
