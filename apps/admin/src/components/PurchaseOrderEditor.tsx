'use client';

import { formatMoney, t } from '@kapda/catalog';
import type { MessageKey, PurchaseOrderView, StockLevelView, SupplierView } from '@kapda/catalog';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import {
  cancelPurchaseOrder,
  createPurchaseOrder,
  fetchStockLevels,
  fetchSuppliers,
  sendPurchaseOrder,
  updatePurchaseOrder,
} from '@/lib/admin-api';
import { ApiError } from '@/lib/api';

const input = 'rounded-card border border-line bg-white px-3 py-2 text-base';
const button =
  'tap inline-flex items-center justify-center rounded-pill px-4 text-sm font-bold disabled:opacity-50';

interface LineDraft {
  variantId: string;
  sku: string;
  barcode?: string | null;
  productTitle: string;
  size: string;
  colour: string;
  qtyOrdered: string;
  unitCost: string;
  qtyReceived: number;
}

const toDrafts = (order: PurchaseOrderView): LineDraft[] =>
  order.lines.map((l) => ({
    ...l,
    qtyOrdered: String(l.qtyOrdered),
    unitCost: String(l.unitCost),
  }));

const whole = (v: string, min: number) =>
  Number.isInteger(Number(v)) && Number(v) >= min && v !== '';

/** Drafts a purchase order, or shows and edits one. Lines change only while it is a draft. */
export function PurchaseOrderEditor({ order }: { order: PurchaseOrderView | null }) {
  const router = useRouter();
  const [current, setCurrent] = useState<PurchaseOrderView | null>(order);
  const [suppliers, setSuppliers] = useState<SupplierView[]>([]);
  const [supplierId, setSupplierId] = useState(order?.supplierId ?? '');
  const [expectedAt, setExpectedAt] = useState(order?.expectedAt ?? '');
  const [note, setNote] = useState(order?.note ?? '');
  const [lines, setLines] = useState<LineDraft[]>(order ? toDrafts(order) : []);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<StockLevelView[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    fetchSuppliers()
      .then(setSuppliers)
      .catch(() => setSuppliers([]));
  }, []);

  const currency = current?.currency ?? suppliers[0]?.currency ?? 'INR';
  const editable = current === null || current.status === 'draft';
  const valid =
    supplierId !== '' &&
    lines.length > 0 &&
    lines.every((l) => whole(l.qtyOrdered, 1) && whole(l.unitCost, 0));
  const total = valid
    ? lines.reduce((sum, l) => sum + Number(l.qtyOrdered) * Number(l.unitCost), 0)
    : null;

  const body = () => ({
    supplierId,
    expectedAt: expectedAt || null,
    note: note.trim() || null,
    lines: lines.map((l) => ({
      variantId: l.variantId,
      qtyOrdered: Number(l.qtyOrdered),
      unitCost: Number(l.unitCost),
    })),
  });

  const run = async (action: () => Promise<PurchaseOrderView>, okText: string) => {
    setBusy(true);
    setNotice(null);
    try {
      const saved = await action();
      setCurrent(saved);
      setLines(toDrafts(saved));
      setNotice({ kind: 'ok', text: okText });
      if (current === null) router.replace(`/inventory/purchase-orders/${saved.id}`);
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

  const search = async () => {
    if (!q.trim()) {
      setHits([]);
      return;
    }
    try {
      setHits((await fetchStockLevels({ q: q.trim(), pageSize: 10 })).items);
    } catch {
      setHits([]);
    }
  };

  const addLine = (hit: StockLevelView) => {
    if (!lines.some((l) => l.variantId === hit.variantId)) {
      setLines([
        ...lines,
        {
          variantId: hit.variantId,
          sku: hit.sku,
          productTitle: hit.productTitle,
          size: hit.size,
          colour: hit.colour,
          qtyOrdered: String(hit.reorderQty || 1),
          unitCost: String(hit.avgCost || 0),
          qtyReceived: 0,
        },
      ]);
    }
    setHits([]);
    setQ('');
  };

  const setLine = (i: number, patch: Partial<LineDraft>) =>
    setLines(lines.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  return (
    <section>
      <p className="text-sm">
        <Link href="/inventory/purchase-orders" className="underline">
          {t('admin.inventory.purchaseOrders')}
        </Link>
      </p>
      <h1 className="text-xl font-extrabold">
        {current ? current.number : t('admin.inventory.newPurchaseOrder')}
      </h1>
      {current && (
        <p className="mt-1 text-sm text-muted">
          {t(`admin.inventory.poStatus.${current.status}` as MessageKey)} · {current.supplierName}
          {current.unitsShort > 0 && (
            <span className="ml-2 rounded-pill bg-coral-soft px-2 text-xs font-bold text-coral">
              {t('admin.inventory.shortBadge', { units: current.unitsShort })}
            </span>
          )}
          {current.unitsReceived > current.unitsOrdered && (
            <span className="ml-2 rounded-pill bg-coral-soft px-2 text-xs font-bold text-coral">
              {t('admin.inventory.overBadge', {
                units: current.unitsReceived - current.unitsOrdered,
              })}
            </span>
          )}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className={`my-4 rounded-card px-4 py-3 text-sm font-semibold ${
            notice.kind === 'ok' ? 'bg-success/10 text-success' : 'bg-coral-soft text-coral'
          }`}
        >
          {notice.text}
        </p>
      )}
      <form
        aria-label={t('admin.inventory.poLines')}
        className="mt-4 flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid) return;
          void run(
            () => (current ? updatePurchaseOrder(current.id, body()) : createPurchaseOrder(body())),
            t('admin.inventory.poSaved'),
          );
        }}
      >
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm font-semibold">
            {t('admin.inventory.poSupplier')}
            <select
              required
              disabled={!editable}
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
              className={`${input} w-64`}
            >
              <option value="">—</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
              {current && !suppliers.some((s) => s.id === current.supplierId) && (
                <option value={current.supplierId}>{current.supplierName}</option>
              )}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold">
            {t('admin.inventory.poExpected')}
            <input
              type="date"
              disabled={!editable}
              value={expectedAt}
              onChange={(e) => setExpectedAt(e.target.value)}
              className={input}
            />
          </label>
          <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
            {t('admin.inventory.poNote')}
            <input
              maxLength={1000}
              disabled={!editable}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className={input}
            />
          </label>
        </div>

        {editable && (
          <div className="flex flex-wrap items-end gap-2" role="search">
            <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
              {t('admin.inventory.poAddLine')}
              <input
                type="search"
                value={q}
                placeholder={t('admin.inventory.poSearchSku')}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void search();
                  }
                }}
                className={`${input} w-full max-w-md`}
              />
            </label>
            <button
              type="button"
              onClick={() => void search()}
              className={`${button} border-2 border-ink`}
            >
              {t('search.title')}
            </button>
            {hits.length > 0 && (
              <ul className="w-full divide-y divide-line rounded-card border border-line bg-white">
                {hits.map((h) => (
                  <li
                    key={h.variantId}
                    className="flex items-center justify-between gap-3 px-4 py-2 text-sm"
                  >
                    <span>
                      <span className="font-semibold">{h.productTitle}</span> · {h.sku} · {h.size} ·{' '}
                      {h.colour}
                    </span>
                    <button
                      type="button"
                      onClick={() => addLine(h)}
                      className={`${button} border-2 border-ink`}
                      aria-label={`${t('admin.inventory.poAddLine')} ${h.sku}`}
                    >
                      +
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <ul className="divide-y divide-line rounded-card border border-line bg-white">
          {lines.length === 0 && (
            <li className="px-4 py-3 text-sm text-muted">{t('admin.inventory.poAddLine')}</li>
          )}
          {lines.map((l, i) => (
            <li key={l.variantId} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-56 flex-1">
                <p className="font-semibold">{l.productTitle}</p>
                <p className="text-sm text-muted">
                  {l.sku} · {l.size} · {l.colour}
                </p>
              </div>
              <label className="flex flex-col text-sm text-muted">
                {t('admin.inventory.poQty')}
                <input
                  type="number"
                  min={1}
                  step={1}
                  required
                  disabled={!editable}
                  aria-label={`${t('admin.inventory.poQty')} ${l.sku}`}
                  value={l.qtyOrdered}
                  onChange={(e) => setLine(i, { qtyOrdered: e.target.value })}
                  className={`${input} w-28 text-ink`}
                />
              </label>
              <label className="flex flex-col text-sm text-muted">
                {t('admin.inventory.poUnitCost')}
                <input
                  type="number"
                  min={0}
                  step={1}
                  required
                  disabled={!editable}
                  aria-label={`${t('admin.inventory.poUnitCost')} ${l.sku}`}
                  value={l.unitCost}
                  onChange={(e) => setLine(i, { unitCost: e.target.value })}
                  className={`${input} w-36 text-ink`}
                />
              </label>
              {current && (
                <p className="w-24 text-right text-sm">
                  <span className="block text-muted">{t('admin.inventory.poReceived')}</span>
                  <span className="font-semibold">{l.qtyReceived}</span>
                </p>
              )}
              <p className="w-28 text-right text-sm font-semibold">
                {whole(l.qtyOrdered, 1) && whole(l.unitCost, 0)
                  ? formatMoney(Number(l.qtyOrdered) * Number(l.unitCost), currency)
                  : '—'}
              </p>
              {editable && (
                <button
                  type="button"
                  onClick={() => setLines(lines.filter((_, j) => j !== i))}
                  className={`${button} border-2 border-ink`}
                  aria-label={`${t('admin.inventory.poRemove')} ${l.sku}`}
                >
                  {t('admin.inventory.poRemove')}
                </button>
              )}
            </li>
          ))}
        </ul>
        <p className="text-right text-sm">
          {t('admin.inventory.poTotal')}:{' '}
          <span className="font-extrabold">
            {total === null ? '—' : formatMoney(total, currency)}
          </span>
        </p>
        <div className="flex flex-wrap gap-3">
          {editable && (
            <button
              type="submit"
              disabled={busy || !valid}
              className={`${button} bg-ink text-white`}
            >
              {current ? t('admin.inventory.poSaveDraft') : t('admin.inventory.poCreate')}
            </button>
          )}
          {current?.status === 'draft' && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(() => sendPurchaseOrder(current.id), t('admin.inventory.poSent'))
              }
              className={`${button} bg-coral text-white`}
            >
              {t('admin.inventory.poSend')}
            </button>
          )}
          {current && (current.status === 'sent' || current.status === 'partly_received') && (
            <Link
              href={`/inventory/purchase-orders/${current.id}/receive`}
              className={`${button} bg-coral text-white`}
            >
              {t('admin.inventory.receive')}
            </Link>
          )}
          {current && (current.status === 'draft' || current.status === 'sent') && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(() => cancelPurchaseOrder(current.id), t('admin.inventory.poCancelled'))
              }
              className={`${button} border-2 border-ink`}
            >
              {t('admin.inventory.poCancel')}
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
