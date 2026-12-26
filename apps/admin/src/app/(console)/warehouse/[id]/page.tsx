'use client';

import { t } from '@kapda/catalog';
import type { MessageKey, PickListView, ShipmentView } from '@kapda/catalog';
import Link from 'next/link';
import { use, useEffect, useRef, useState } from 'react';

import { formatDay } from '@/components/DataTable';
import { fetchPickList, openPdf, packOrder } from '@/lib/admin-api';
import { ApiError } from '@/lib/api';

const input = 'rounded-card border border-line bg-white px-3 py-2 text-base';
const button =
  'tap inline-flex items-center justify-center rounded-pill px-4 text-sm font-bold disabled:opacity-50';

type Mismatch = { missing?: { sku: string; quantity: number }[]; unexpected?: string[] };

/**
 * Pick and pack one order (FUL-1). The pick list is sorted by bin and prints on its own; the
 * scan field keeps focus and ticks a unit off its line per scan. Packing with every unit scanned
 * sends the scans so the API can check the parcel; the API books the courier and the label and
 * invoice open for printing.
 */
export default function PackPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [list, setList] = useState<PickListView | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [scans, setScans] = useState<string[]>([]);
  const [scan, setScan] = useState('');
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const scanRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    fetchPickList(id)
      .then((l) => {
        if (cancelled) return;
        setList(l);
        setState('ready');
      })
      .catch(() => !cancelled && setState('error'));
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (state === 'loading') {
    return (
      <p className="text-sm text-muted" aria-busy>
        {t('admin.table.loading')}
      </p>
    );
  }
  if (state === 'error' || !list) {
    return (
      <p role="alert" className="text-sm font-semibold text-coral">
        {t('admin.table.error')}
      </p>
    );
  }

  const countFor = (line: PickListView['lines'][number]) =>
    scans.filter((c) => c === line.sku || (line.barcode !== null && c === line.barcode)).length;
  const total = list.lines.reduce((n, l) => n + l.quantity, 0);
  const done = list.lines.reduce((n, l) => n + Math.min(countFor(l), l.quantity), 0);
  const allScanned = list.lines.every((l) => countFor(l) === l.quantity);
  const packable = list.status === 'placed';

  const onScan = () => {
    const code = scan.trim();
    setScan('');
    if (!code) return;
    const line = list.lines.find((l) => l.sku === code || l.barcode === code);
    if (!line) {
      setNotice({ kind: 'error', text: t('admin.pack.scanUnknown', { code }) });
    } else if (countFor(line) >= line.quantity) {
      setNotice({ kind: 'error', text: t('admin.pack.scanExtra', { sku: line.sku }) });
    } else {
      setNotice(null);
      setScans([...scans, code]);
    }
    scanRef.current?.focus();
  };

  const pack = async (withScans: boolean) => {
    setBusy(true);
    setNotice(null);
    try {
      const parcel: ShipmentView = await packOrder(id, withScans ? scans : undefined);
      setList({ ...list, status: 'packed', shipment: parcel });
      setNotice({
        kind: 'ok',
        text: t('admin.pack.packed', { courier: parcel.courier, awb: parcel.awb }),
      });
    } catch (err) {
      if (err instanceof ApiError && err.body['reason'] === 'scan_mismatch') {
        const m = err.body as Mismatch;
        const parts = [t('admin.pack.mismatch')];
        if (m.missing?.length) {
          parts.push(
            t('admin.pack.missing', {
              list: m.missing.map((x) => `${x.sku} × ${x.quantity}`).join(', '),
            }),
          );
        }
        if (m.unexpected?.length) {
          parts.push(t('admin.pack.unexpected', { list: m.unexpected.join(', ') }));
        }
        setNotice({ kind: 'error', text: parts.join(' ') });
      } else {
        const reason = err instanceof ApiError ? err.body.message : '';
        setNotice({
          kind: 'error',
          text: t('admin.queue.packFailed', { number: list.number, reason }),
        });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/warehouse" className="text-sm text-muted underline print:hidden">
            {t('admin.queue.title')}
          </Link>
          <h1 className="text-xl font-extrabold">
            {t('admin.pack.title', { number: list.number })}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {list.paymentMethod === 'cod' ? t('orders.payOnDelivery') : t('orders.paidOnline')} ·{' '}
            {t('admin.pack.promised')} {formatDay(list.promisedBy)} ·{' '}
            {t(`orders.status.${list.status}` as MessageKey)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <button
            type="button"
            onClick={() => window.print()}
            className={`${button} border-2 border-ink`}
          >
            {t('admin.pack.print')}
          </button>
          {list.shipment && (
            <>
              <button
                type="button"
                onClick={() => void openPdf(`/v1/admin/orders/${id}/label.pdf`)}
                className={`${button} border-2 border-ink`}
              >
                {t('admin.pack.label')}
              </button>
              <button
                type="button"
                onClick={() => void openPdf(`/v1/admin/orders/${id}/invoice.pdf`)}
                className={`${button} border-2 border-ink`}
              >
                {t('admin.pack.invoice')}
              </button>
            </>
          )}
        </div>
      </div>
      <p className="mt-2 mb-4 text-sm text-muted print:hidden">{t('admin.pack.hint')}</p>
      {notice && (
        <p
          role={notice.kind === 'ok' ? 'status' : 'alert'}
          className={`mb-4 rounded-card px-4 py-3 text-sm font-semibold print:hidden ${
            notice.kind === 'ok' ? 'bg-success/10 text-success' : 'bg-coral-soft text-coral'
          }`}
        >
          {notice.text}
        </p>
      )}
      {list.shipment && (
        <p className="mb-4 text-sm">
          <span className="font-semibold">{list.shipment.courier}</span> · {list.shipment.awb}
        </p>
      )}
      {packable && (
        <form
          role="search"
          className="mb-4 print:hidden"
          onSubmit={(e) => {
            e.preventDefault();
            onScan();
          }}
        >
          <label className="flex flex-col gap-1 text-sm font-semibold">
            {t('admin.inventory.scan')}
            <input
              ref={scanRef}
              autoFocus
              autoComplete="off"
              value={scan}
              onChange={(e) => setScan(e.target.value)}
              className={`${input} h-14 w-full max-w-md text-lg`}
            />
          </label>
          <p className="mt-1 text-sm text-muted" data-testid="pack-progress">
            {t('admin.pack.scanned', { done, total })}
          </p>
        </form>
      )}
      <table
        className="w-full rounded-card border border-line bg-white text-sm"
        data-testid="pick-list"
      >
        <thead className="bg-cream text-left text-xs tracking-wide text-muted uppercase">
          <tr>
            <th className="px-4 py-2">{t('admin.pack.bin')}</th>
            <th className="px-4 py-2">{t('admin.inventory.sku')}</th>
            <th className="px-4 py-2">{t('admin.inventory.product')}</th>
            <th className="px-4 py-2 text-right">{t('admin.queue.items')}</th>
            {packable && (
              <th className="px-4 py-2 text-right print:hidden">{t('admin.pack.scannedCol')}</th>
            )}
          </tr>
        </thead>
        <tbody>
          {list.lines.map((l) => {
            const n = countFor(l);
            return (
              <tr key={l.orderItemId} className="border-t border-line">
                <td className="px-4 py-2 font-semibold">{l.bin ?? t('admin.pack.noBin')}</td>
                <td className="px-4 py-2">
                  {l.sku}
                  {l.barcode && <span className="block text-xs text-muted">{l.barcode}</span>}
                </td>
                <td className="px-4 py-2">
                  {l.title}
                  <span className="block text-xs text-muted">
                    {l.size} · {l.colour}
                  </span>
                </td>
                <td className="px-4 py-2 text-right">{l.quantity}</td>
                {packable && (
                  <td
                    className={`px-4 py-2 text-right font-semibold print:hidden ${
                      n === l.quantity ? 'text-success' : ''
                    }`}
                  >
                    {n} / {l.quantity}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      {packable && (
        <div className="mt-4 flex flex-wrap gap-2 print:hidden">
          <button
            type="button"
            disabled={busy || !allScanned}
            onClick={() => void pack(true)}
            className={`${button} bg-coral text-white`}
          >
            {t('admin.pack.pack')}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void pack(false)}
            className={`${button} border-2 border-ink`}
          >
            {t('admin.pack.packWithoutScan')}
          </button>
        </div>
      )}
    </section>
  );
}
