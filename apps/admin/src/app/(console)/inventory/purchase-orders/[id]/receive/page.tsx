'use client';

import { t } from '@kapda/catalog';
import type { GoodsReceiptView, MessageKey, PurchaseOrderView } from '@kapda/catalog';
import Link from 'next/link';
import { use, useEffect, useRef, useState } from 'react';

import { formatDateTime } from '@/components/DataTable';
import {
  closePurchaseOrderShort,
  fetchPurchaseOrder,
  fetchReceipts,
  recordReceipt,
} from '@/lib/admin-api';
import { ApiError } from '@/lib/api';

const input = 'rounded-card border border-line bg-white px-3 py-2 text-base';
const button =
  'tap inline-flex items-center justify-center rounded-pill px-4 text-sm font-bold disabled:opacity-50';
const bigButton =
  'tap flex size-12 items-center justify-center rounded-pill border-2 border-ink text-xl font-bold';

/**
 * Receives a delivery on a tablet (STK-6). The scan field keeps focus: each scan or typed SKU
 * adds one unit to that line; counts can also be corrected by hand before recording.
 */
export default function ReceivePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [order, setOrder] = useState<PurchaseOrderView | null>(null);
  const [receipts, setReceipts] = useState<GoodsReceiptView[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [scan, setScan] = useState('');
  const [note, setNote] = useState('');
  const [shortNote, setShortNote] = useState('');
  const [closing, setClosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const scanRef = useRef<HTMLInputElement>(null);

  const load = async () => {
    const [o, r] = await Promise.all([fetchPurchaseOrder(id), fetchReceipts(id)]);
    setOrder(o);
    setReceipts(r);
  };
  useEffect(() => {
    Promise.all([fetchPurchaseOrder(id), fetchReceipts(id)])
      .then(([o, r]) => {
        setOrder(o);
        setReceipts(r);
      })
      .catch(() => setOrder(null));
  }, [id]);

  const fail = (err: unknown) =>
    setNotice({
      kind: 'error',
      text: t('admin.inventory.failed', {
        reason: err instanceof ApiError ? err.body.message : '',
      }),
    });

  if (!order) return <p className="text-sm text-muted">{t('admin.table.loading')}</p>;

  const receiving = order.status === 'sent' || order.status === 'partly_received';
  const units = Object.values(counts).reduce((s, n) => s + n, 0);

  const bump = (lineId: string, delta: number) =>
    setCounts((c) => ({ ...c, [lineId]: Math.max(0, (c[lineId] ?? 0) + delta) }));

  const onScan = () => {
    const code = scan.trim();
    setScan('');
    if (!code) return;
    // The API resolves barcodes too, but matching here gives instant feedback on the shelf.
    const line =
      order.lines.find((l) => l.sku === code) ?? order.lines.find((l) => l.barcode === code);
    if (!line) {
      setNotice({ kind: 'error', text: t('admin.inventory.scanUnknown', { code }) });
      return;
    }
    setNotice(null);
    bump(line.id, 1);
  };

  const record = async () => {
    const lines = Object.entries(counts)
      .filter(([, qty]) => qty > 0)
      .map(([poLineId, qty]) => ({ poLineId, qty }));
    if (lines.length === 0) return;
    setBusy(true);
    setNotice(null);
    try {
      await recordReceipt(id, { lines, ...(note.trim() ? { note: note.trim() } : {}) });
      setCounts({});
      setNote('');
      await load();
      setNotice({ kind: 'ok', text: t('admin.inventory.receiptRecorded') });
      scanRef.current?.focus();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const closeShort = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const closed = await closePurchaseOrderShort(id, shortNote.trim());
      setOrder(closed);
      setClosing(false);
      setNotice({
        kind: 'ok',
        text: t('admin.inventory.closedShort', { units: closed.unitsShort }),
      });
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section>
      <p className="text-sm">
        <Link href={`/inventory/purchase-orders/${order.id}`} className="underline">
          {order.number}
        </Link>
      </p>
      <h1 className="text-xl font-extrabold">{t('admin.inventory.receive')}</h1>
      <p className="mt-1 mb-4 text-sm text-muted">
        {t(`admin.inventory.poStatus.${order.status}` as MessageKey)} · {order.supplierName} ·{' '}
        {t('admin.inventory.receiveHint')}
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
      {receiving && (
        <form
          role="search"
          className="mb-4"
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
        </form>
      )}
      <ul className="divide-y divide-line rounded-card border border-line bg-white">
        {order.lines.map((l) => {
          const now = counts[l.id] ?? 0;
          return (
            <li key={l.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-56 flex-1">
                <p className="font-semibold">{l.productTitle}</p>
                <p className="text-sm text-muted">
                  {l.sku} · {l.size} · {l.colour}
                </p>
              </div>
              <p className="w-20 text-right text-sm">
                <span className="block text-muted">{t('admin.inventory.ordered')}</span>
                <span className="font-semibold">{l.qtyOrdered}</span>
              </p>
              <p className="w-24 text-right text-sm">
                <span className="block text-muted">{t('admin.inventory.receivedSoFar')}</span>
                <span
                  className={`font-semibold ${l.qtyReceived > l.qtyOrdered ? 'text-coral' : ''}`}
                >
                  {l.qtyReceived}
                </span>
              </p>
              {receiving && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => bump(l.id, -1)}
                    className={bigButton}
                    aria-label={`− ${l.sku}`}
                  >
                    −
                  </button>
                  <label className="flex flex-col text-sm text-muted">
                    {t('admin.inventory.thisDelivery')}
                    <input
                      type="number"
                      min={0}
                      inputMode="numeric"
                      aria-label={`${t('admin.inventory.thisDelivery')} ${l.sku}`}
                      value={now}
                      onChange={(e) =>
                        setCounts({ ...counts, [l.id]: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className={`${input} h-12 w-24 text-center text-lg font-bold text-ink`}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => bump(l.id, 1)}
                    className={bigButton}
                    aria-label={`+ ${l.sku}`}
                  >
                    +
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {receiving && (
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
            {t('admin.inventory.receiptNote')}
            <input
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className={input}
            />
          </label>
          <button
            type="button"
            disabled={busy || units === 0}
            onClick={() => void record()}
            className={`${button} h-12 bg-coral px-6 text-white`}
          >
            {t('admin.inventory.recordReceipt', { units })}
          </button>
          {order.status === 'partly_received' && !closing && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setClosing(true)}
              className={`${button} h-12 border-2 border-ink`}
            >
              {t('admin.inventory.closeShort')}
            </button>
          )}
        </div>
      )}
      {closing && (
        <form
          aria-label={t('admin.inventory.closeShort')}
          className="mt-4 flex flex-wrap items-end gap-3 rounded-card border border-line bg-white p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void closeShort();
          }}
        >
          <p className="w-full text-sm text-muted">{t('admin.inventory.closeShortHint')}</p>
          <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
            {t('admin.inventory.closeShortNote')}
            <input
              required
              maxLength={500}
              value={shortNote}
              onChange={(e) => setShortNote(e.target.value)}
              className={input}
            />
          </label>
          <button
            type="submit"
            disabled={busy || !shortNote.trim()}
            className={`${button} bg-ink text-white`}
          >
            {t('admin.inventory.closeShort')}
          </button>
          <button
            type="button"
            onClick={() => setClosing(false)}
            className={`${button} border-2 border-ink`}
          >
            {t('admin.inventory.cancel')}
          </button>
        </form>
      )}
      <h2 className="mt-8 text-lg font-extrabold">{t('admin.inventory.previousReceipts')}</h2>
      {receipts.length === 0 ? (
        <p className="mt-2 text-sm text-muted">{t('admin.inventory.noReceipts')}</p>
      ) : (
        <ul className="mt-2 divide-y divide-line rounded-card border border-line bg-white">
          {receipts.map((r) => (
            <li key={r.id} className="px-4 py-3 text-sm">
              <p className="font-semibold">
                {formatDateTime(r.receivedAt)}
                {r.note ? ` · ${r.note}` : ''}
              </p>
              <p className="text-muted">{r.lines.map((l) => `${l.sku} × ${l.qty}`).join(', ')}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
