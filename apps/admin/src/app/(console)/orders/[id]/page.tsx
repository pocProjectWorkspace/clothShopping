'use client';

import { formatMoney, t } from '@kapda/catalog';
import type { AdminOrderView, MessageKey } from '@kapda/catalog';
import Link from 'next/link';
import { use, useEffect, useState } from 'react';

import { formatDateTime } from '@/components/DataTable';
import {
  cancelOrderForShopper,
  fetchAdminOrder,
  raiseReturnForShopper,
  refundOrder,
} from '@/lib/admin-api';
import { ApiError } from '@/lib/api';

const RETURN_REASONS = [
  'size_fit',
  'damaged',
  'defective',
  'not_as_described',
  'wrong_item',
  'changed_mind',
] as const;

const input = 'rounded-card border border-line bg-white px-3 py-2 text-sm';
const button =
  'tap inline-flex items-center justify-center rounded-pill px-4 text-sm font-bold disabled:opacity-50';
const card = 'rounded-card border border-line bg-white p-4';
const table = 'w-full text-sm';
const head = 'text-left text-xs tracking-wide text-muted uppercase';

type Panel = 'cancel' | 'refund' | 'return';

/**
 * One order for support (ADM-2): who and where, what, the money, the parcel, every status
 * change, and the three things support does for a shopper who calls: cancel, refund, return.
 * The API decides what is allowed; this screen only offers what the view says is possible.
 */
export default function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [order, setOrder] = useState<AdminOrderView | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [panel, setPanel] = useState<Panel | null>(null);
  const [reason, setReason] = useState('');
  const [amount, setAmount] = useState('');
  const [kind, setKind] = useState<'return' | 'exchange'>('return');
  const [returnReason, setReturnReason] = useState<string>('size_fit');
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () =>
    fetchAdminOrder(id)
      .then((o) => {
        setOrder(o);
        setState('ready');
      })
      .catch(() => setState('error'));
  useEffect(() => {
    let cancelled = false;
    fetchAdminOrder(id)
      .then((o) => {
        if (cancelled) return;
        setOrder(o);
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
  if (state === 'error' || !order) {
    return (
      <p role="alert" className="text-sm font-semibold text-coral">
        {t('admin.table.error')}
      </p>
    );
  }

  const money = (n: number) => formatMoney(n, order.currency);
  const act = async (run: () => Promise<string>) => {
    setBusy(true);
    setNotice(null);
    try {
      const text = await run();
      setNotice({ kind: 'ok', text });
      setPanel(null);
      setReason('');
      setAmount('');
      setQuantities({});
      await load();
    } catch (err) {
      setNotice({
        kind: 'error',
        text: t('admin.orders.failed', { reason: err instanceof ApiError ? err.body.message : '' }),
      });
    } finally {
      setBusy(false);
    }
  };
  const returnItems = Object.entries(quantities)
    .filter(([, qty]) => qty > 0)
    .map(([orderItemId, quantity]) => ({ orderItemId, quantity }));

  return (
    <section>
      <Link href="/orders" className="text-sm text-muted underline">
        {t('admin.orders.title')}
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold">{order.number}</h1>
          <p className="mt-1 text-sm text-muted">
            {t(`orders.status.${order.status}` as MessageKey)} ·{' '}
            {order.paymentMethod === 'cod' ? t('orders.payOnDelivery') : t('orders.paidOnline')} ·{' '}
            {formatDateTime(order.placedAt ?? order.createdAt)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {order.canCancel && (
            <button
              type="button"
              onClick={() => setPanel('cancel')}
              className={`${button} border-2 border-ink`}
            >
              {t('admin.orders.cancel')}
            </button>
          )}
          {order.status !== 'pending_payment' && order.status !== 'cancelled' && (
            <button
              type="button"
              onClick={() => setPanel('refund')}
              className={`${button} border-2 border-ink`}
            >
              {t('admin.orders.refund')}
            </button>
          )}
          {order.canReturn && (
            <button
              type="button"
              onClick={() => setPanel('return')}
              className={`${button} border-2 border-ink`}
            >
              {t('admin.orders.raiseReturn')}
            </button>
          )}
        </div>
      </div>
      {notice && (
        <p
          role={notice.kind === 'ok' ? 'status' : 'alert'}
          className={`my-4 rounded-card px-4 py-3 text-sm font-semibold ${
            notice.kind === 'ok' ? 'bg-success/10 text-success' : 'bg-coral-soft text-coral'
          }`}
        >
          {notice.text}
        </p>
      )}

      {panel === 'cancel' && (
        <form
          className={`${card} my-4 flex flex-wrap items-end gap-3`}
          onSubmit={(e) => {
            e.preventDefault();
            void act(async () => {
              const res = await cancelOrderForShopper(order.id, reason.trim());
              return t('admin.orders.cancelled', { number: res.number });
            });
          }}
        >
          <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
            {t('admin.orders.reason')}
            <input
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className={input}
            />
          </label>
          <button type="submit" disabled={busy} className={`${button} bg-coral text-white`}>
            {t('admin.orders.confirmCancel')}
          </button>
          <button
            type="button"
            onClick={() => setPanel(null)}
            className={`${button} border-2 border-ink`}
          >
            {t('admin.inventory.cancel')}
          </button>
        </form>
      )}
      {panel === 'refund' && (
        <form
          className={`${card} my-4 flex flex-wrap items-end gap-3`}
          onSubmit={(e) => {
            e.preventDefault();
            void act(async () => {
              const r = await refundOrder(order.id, Number(amount), reason.trim());
              return t('admin.orders.refunded', { amount: money(r.amount) });
            });
          }}
        >
          <label className="flex flex-col gap-1 text-sm font-semibold">
            {t('admin.orders.refundAmount', { currency: order.currency })}
            <input
              required
              type="number"
              min={1}
              step={1}
              max={order.totals.total}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className={`${input} w-40`}
            />
          </label>
          <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
            {t('admin.orders.reason')}
            <input
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className={input}
            />
          </label>
          <button type="submit" disabled={busy} className={`${button} bg-coral text-white`}>
            {t('admin.orders.confirmRefund')}
          </button>
          <button
            type="button"
            onClick={() => setPanel(null)}
            className={`${button} border-2 border-ink`}
          >
            {t('admin.inventory.cancel')}
          </button>
        </form>
      )}
      {panel === 'return' && (
        <form
          className={`${card} my-4 flex flex-col gap-3`}
          onSubmit={(e) => {
            e.preventDefault();
            void act(async () => {
              const r = await raiseReturnForShopper(order.id, {
                kind,
                reason: returnReason,
                note: reason.trim() || undefined,
                items: returnItems,
              });
              return t('admin.orders.returnRaised', {
                kind: t(`orders.returnKind.${r.kind}` as MessageKey),
              });
            });
          }}
        >
          <div className="flex flex-wrap gap-3">
            <label className="flex flex-col gap-1 text-sm font-semibold">
              {t('admin.returns.kind')}
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as 'return' | 'exchange')}
                className={input}
              >
                <option value="return">{t('orders.returnKind.return')}</option>
                <option value="exchange">{t('orders.returnKind.exchange')}</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold">
              {t('admin.returns.reason')}
              <select
                value={returnReason}
                onChange={(e) => setReturnReason(e.target.value)}
                className={input}
              >
                {RETURN_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {t(`return.reason.${r}` as MessageKey)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
              {t('admin.orders.note')}
              <input value={reason} onChange={(e) => setReason(e.target.value)} className={input} />
            </label>
          </div>
          <ul className="divide-y divide-line">
            {order.items.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                <span className="flex-1">
                  {i.title} · {i.size} · {i.colour}
                </span>
                <label className="flex items-center gap-2">
                  {t('admin.orders.unitsToReturn')}
                  <input
                    type="number"
                    min={0}
                    max={i.quantity}
                    value={quantities[i.id] ?? 0}
                    onChange={(e) =>
                      setQuantities({ ...quantities, [i.id]: Number(e.target.value) })
                    }
                    className={`${input} w-20`}
                  />
                </label>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={busy || returnItems.length === 0 || kind === 'exchange'}
              className={`${button} bg-coral text-white`}
            >
              {t('admin.orders.confirmReturn')}
            </button>
            <button
              type="button"
              onClick={() => setPanel(null)}
              className={`${button} border-2 border-ink`}
            >
              {t('admin.inventory.cancel')}
            </button>
          </div>
          {kind === 'exchange' && (
            <p className="text-sm text-muted">{t('admin.orders.exchangeHint')}</p>
          )}
        </form>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className={card} data-testid="order-customer">
          <h2 className="mb-2 font-bold">{t('admin.orders.customer')}</h2>
          <p className="text-sm">{order.customer.name ?? '—'}</p>
          <p className="text-sm">{order.customer.phone ?? ''}</p>
          <p className="text-sm text-muted">{order.customer.email ?? ''}</p>
          <h3 className="mt-3 mb-1 text-xs tracking-wide text-muted uppercase">
            {t('checkout.address')}
          </h3>
          <p className="text-sm">
            {order.address.name}
            <br />
            {[order.address.line1, order.address.line2, order.address.landmark, order.address.area]
              .filter(Boolean)
              .join(', ')}
            <br />
            {order.address.city}, {order.address.region} {order.address.postalCode ?? ''}
            <br />
            {order.address.phone}
          </p>
        </div>
        <div className={`${card} lg:col-span-2`}>
          <h2 className="mb-2 font-bold">{t('orders.items')}</h2>
          <table className={table} data-testid="order-items">
            <thead className={head}>
              <tr>
                <th className="py-1 pr-3">{t('admin.inventory.product')}</th>
                <th className="py-1 pr-3 text-right">{t('admin.queue.items')}</th>
                <th className="py-1 text-right">{t('admin.orders.unitPrice')}</th>
              </tr>
            </thead>
            <tbody>
              {order.items.map((i) => (
                <tr key={i.id} className="border-t border-line">
                  <td className="py-2 pr-3">
                    {i.title}
                    <span className="block text-xs text-muted">
                      {i.size} · {i.colour}
                    </span>
                  </td>
                  <td className="py-2 pr-3 text-right">{i.quantity}</td>
                  <td className="py-2 text-right">{money(i.unitPrice)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <dl className="mt-3 grid grid-cols-2 gap-1 text-sm sm:w-80 sm:justify-self-end">
            <dt className="text-muted">{t('admin.reports.discounts')}</dt>
            <dd className="text-right">
              {money(order.totals.productDiscount + order.totals.couponDiscount)}
            </dd>
            <dt className="text-muted">{t('admin.reports.delivery')}</dt>
            <dd className="text-right">{money(order.totals.deliveryFee)}</dd>
            <dt className="text-muted">{t('admin.reports.tax')}</dt>
            <dd className="text-right">{money(order.totals.taxTotal)}</dd>
            <dt className="font-bold">{t('admin.queue.total')}</dt>
            <dd className="text-right font-bold">{money(order.totals.total)}</dd>
          </dl>
        </div>
        <div className={card} data-testid="order-timeline">
          <h2 className="mb-2 font-bold">{t('admin.orders.timeline')}</h2>
          <ol className="flex flex-col gap-2 text-sm">
            {order.events.map((e, i) => (
              <li key={i} className="border-l-2 border-coral pl-3">
                <span className="font-semibold">
                  {t(`orders.status.${e.toStatus}` as MessageKey)}
                </span>
                <span className="block text-xs text-muted">
                  {formatDateTime(e.at)}
                  {e.reason ? ` · ${e.reason}` : ''}
                </span>
              </li>
            ))}
          </ol>
          {order.shipment && (
            <p className="mt-3 text-sm">
              <span className="font-semibold">{order.shipment.courier}</span> · {order.shipment.awb}{' '}
              · {order.shipment.status}
            </p>
          )}
        </div>
        <div className={card} data-testid="order-refunds">
          <h2 className="mb-2 font-bold">{t('admin.refunds.title')}</h2>
          {order.refunds.length === 0 && (
            <p className="text-sm text-muted">{t('admin.orders.none')}</p>
          )}
          <ul className="flex flex-col gap-2 text-sm">
            {order.refunds.map((r) => (
              <li key={r.id}>
                <span className="font-semibold">{money(r.amount)}</span> · {r.method} ·{' '}
                {t(`orders.refund.${r.status}` as MessageKey, { amount: '' }).trim() || r.status}
                {r.needsPayoutDetails && (
                  <span className="block text-xs text-muted">
                    {t('admin.refunds.awaitingDetails')}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
        <div className={card} data-testid="order-returns">
          <h2 className="mb-2 font-bold">{t('admin.returns.title')}</h2>
          {order.returns.length === 0 && (
            <p className="text-sm text-muted">{t('admin.orders.none')}</p>
          )}
          <ul className="flex flex-col gap-2 text-sm">
            {order.returns.map((r) => (
              <li key={r.id}>
                <span className="font-semibold">
                  {t(`orders.returnKind.${r.kind}` as MessageKey)}
                </span>{' '}
                · {t(`orders.returnStatus.${r.status}` as MessageKey)} ·{' '}
                {t(`return.reason.${r.reason}` as MessageKey)}
                <span className="block text-xs text-muted">{formatDateTime(r.requestedAt)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
