'use client';

import { formatMoney, t } from '@kapda/catalog';
import type { MessageKey, OrderView, RefundView, ReturnView } from '@kapda/catalog';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { useSession } from '@/lib/auth';
import { fetchOrder } from '@/lib/checkout';
import { addressSummary } from '@/lib/checkout.logic';
import { cancelOrder } from '@/lib/orders';
import { formatDate } from '@/lib/orders.logic';
import { market } from '@/lib/market';

import { StatusChip } from './StatusChip';
import { Timeline } from './Timeline';

const money = (amount: number) => formatMoney(amount, market.currency);

type State = { kind: 'loading' } | { kind: 'ready'; order: OrderView } | { kind: 'missing' };

/** One order: progress, parcel, items, address, payment, refunds and returns, with the actions the server allows. */
export function OrderDetailView({ orderId }: { orderId: string }) {
  const session = useSession();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cancelError, setCancelError] = useState(false);

  useEffect(() => {
    if (session.status !== 'signed_in') return;
    let cancelled = false;
    fetchOrder(orderId)
      .then((order) => !cancelled && setState({ kind: 'ready', order }))
      .catch(() => !cancelled && setState({ kind: 'missing' }));
    return () => {
      cancelled = true;
    };
  }, [session.status, orderId]);

  const header = (title: string) => <PageHeader title={title} backHref="/orders" />;

  if (session.status === 'guest') {
    return (
      <>
        {header(t('orders.title'))}
        <EmptyState
          title={t('orders.title')}
          hint={t('orders.signInHint')}
          action={{ href: `/login?next=/orders/${orderId}`, label: t('account.signIn') }}
        />
      </>
    );
  }
  if (state.kind === 'missing') {
    return (
      <>
        {header(t('orders.title'))}
        <EmptyState
          title={t('orders.notFound')}
          hint={t('error.retry')}
          action={{ href: '/orders', label: t('orders.title') }}
        />
      </>
    );
  }
  if (state.kind === 'loading') {
    return (
      <>
        {header(t('orders.title'))}
        <div className="flex flex-col gap-3 px-4" aria-busy>
          <div className="h-40 animate-pulse rounded-card bg-line" />
          <div className="h-24 animate-pulse rounded-card bg-line" />
        </div>
      </>
    );
  }

  const { order } = state;
  const cancel = async () => {
    setBusy(true);
    setCancelError(false);
    try {
      const updated = await cancelOrder(order.id);
      setState({ kind: 'ready', order: updated });
      setConfirming(false);
    } catch {
      setCancelError(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {header(t('orders.detailTitle', { number: order.number }))}
      <div className="flex flex-col gap-4 px-4 pb-28 md:grid md:grid-cols-2 md:items-start">
        <section className="rounded-card border border-line bg-white p-4">
          <div className="mb-4 flex items-center justify-between gap-3">
            <p className="text-xs text-muted">
              {t('orders.placedOn', { date: formatDate(order.placedAt ?? order.createdAt) })}
            </p>
            <StatusChip status={order.status} />
          </div>
          <Timeline status={order.status} />
          {order.expectedDelivery && (
            <p className="mt-4 text-sm font-semibold text-success">
              {t('orders.expected', {
                from: order.expectedDelivery.from,
                to: order.expectedDelivery.to,
              })}
            </p>
          )}
          {order.shipment && (
            <div className="mt-4 flex flex-col gap-1 text-sm text-muted">
              <p>
                {t('orders.shipment', { courier: order.shipment.courier, awb: order.shipment.awb })}
              </p>
              {order.shipment.deliveredAt ? (
                <p>{t('orders.deliveredOn', { date: formatDate(order.shipment.deliveredAt) })}</p>
              ) : (
                order.shipment.promisedBy && (
                  <p>{t('orders.promisedBy', { date: formatDate(order.shipment.promisedBy) })}</p>
                )
              )}
            </div>
          )}
          {order.returnableUntil && order.canReturn && (
            <p className="mt-3 text-xs text-muted">
              {t('orders.returnableUntil', { date: formatDate(order.returnableUntil) })}
            </p>
          )}

          <div className="mt-4 flex flex-col gap-2">
            {order.status === 'pending_payment' && (
              <Link
                href={`/checkout/pay/${order.id}`}
                className="tap inline-flex items-center justify-center rounded-pill bg-coral px-6 font-bold text-white"
              >
                {t('orders.finishPayment')}
              </Link>
            )}
            {order.canReturn && (
              <Link
                href={`/orders/${order.id}/return`}
                className="tap inline-flex items-center justify-center rounded-pill bg-coral px-6 font-bold text-white"
              >
                {t('orders.return')}
              </Link>
            )}
            {order.canCancel && !confirming && (
              <button
                type="button"
                onClick={() => setConfirming(true)}
                className="tap inline-flex items-center justify-center rounded-pill border-2 border-ink bg-white px-6 font-bold text-ink"
              >
                {t('orders.cancel')}
              </button>
            )}
            {confirming && (
              <div
                role="group"
                aria-label={t('orders.cancel')}
                className="rounded-card bg-cream p-3"
              >
                <p className="mb-3 text-sm text-ink">{t('orders.cancelConfirm')}</p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={cancel}
                    className="tap inline-flex flex-1 items-center justify-center rounded-pill bg-ink px-4 font-bold text-white disabled:opacity-60"
                  >
                    {t('orders.cancelYes')}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirming(false)}
                    className="tap inline-flex flex-1 items-center justify-center rounded-pill border-2 border-ink bg-white px-4 font-bold text-ink"
                  >
                    {t('orders.cancelNo')}
                  </button>
                </div>
                {cancelError && (
                  <p role="alert" className="mt-2 text-sm text-coral">
                    {t('orders.cancelFailed')}
                  </p>
                )}
              </div>
            )}
          </div>
        </section>

        <div className="flex flex-col gap-4">
          <section className="rounded-card border border-line bg-white p-4">
            <h2 className="mb-2 text-base font-bold">{t('orders.items')}</h2>
            <ul className="flex flex-col gap-2 text-sm">
              {order.items.map((item) => (
                <li key={item.id} className="flex justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-ink">{item.title}</span>
                    <span className="text-muted">
                      {t('bag.size', { size: item.size })} · {item.quantity} ×{' '}
                      {money(item.unitPrice)}
                    </span>
                  </span>
                  <span className="shrink-0 font-semibold">
                    {money(item.unitPrice * item.quantity)}
                  </span>
                </li>
              ))}
            </ul>
            <dl className="mt-3 flex flex-col gap-1 border-t border-line pt-3 text-sm">
              <Row label={t('bag.totalMrp')} value={money(order.totals.totalMrp)} />
              {order.totals.productDiscount > 0 && (
                <Row
                  label={t('bag.discountOnMrp')}
                  value={`-${money(order.totals.productDiscount)}`}
                />
              )}
              {order.couponCode && (
                <Row
                  label={t('bag.coupon', { code: order.couponCode })}
                  value={`-${money(order.totals.couponDiscount)}`}
                />
              )}
              <Row
                label={t('bag.delivery')}
                value={
                  order.totals.deliveryFee === 0 ? t('bag.free') : money(order.totals.deliveryFee)
                }
              />
              <Row label={t('bag.orderTotal')} value={money(order.totals.total)} strong />
            </dl>
          </section>

          <section className="rounded-card border border-line bg-white p-4 text-sm">
            <h2 className="mb-1 text-base font-bold">{t('orders.deliverTo')}</h2>
            <p className="font-semibold text-ink">{order.address.name}</p>
            <p className="text-muted">{addressSummary(order.address)}</p>
            <h2 className="mt-3 mb-1 text-base font-bold">{t('orders.payment')}</h2>
            <p className="text-muted">
              {order.paymentMethod === 'cod' ? t('orders.payOnDelivery') : t('orders.paidOnline')}
            </p>
          </section>

          {order.refunds.length > 0 && (
            <section className="rounded-card border border-line bg-white p-4 text-sm">
              <h2 className="mb-2 text-base font-bold">{t('orders.refunds')}</h2>
              <ul className="flex flex-col gap-1">
                {order.refunds.map((r) => (
                  <RefundLine key={r.id} refund={r} />
                ))}
              </ul>
            </section>
          )}

          {order.returns.length > 0 && (
            <section className="rounded-card border border-line bg-white p-4 text-sm">
              <h2 className="mb-2 text-base font-bold">{t('orders.returns')}</h2>
              <ul className="flex flex-col gap-3">
                {order.returns.map((r) => (
                  <ReturnLine key={r.id} ret={r} order={order} />
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 ${strong ? 'font-bold text-ink' : 'text-muted'}`}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function RefundLine({ refund }: { refund: RefundView }) {
  return (
    <li className="text-muted">
      {t(`orders.refund.${refund.status}` as MessageKey, { amount: money(refund.amount) })}
      {refund.needsPayoutDetails && (
        <span className="ml-1 font-semibold text-coral">{t('orders.refund.needsPayout')}</span>
      )}
    </li>
  );
}

function ReturnLine({ ret, order }: { ret: ReturnView; order: OrderView }) {
  const titles = ret.items
    .map((line) => order.items.find((i) => i.id === line.orderItemId))
    .filter((i): i is OrderView['items'][number] => Boolean(i))
    .map((i) => i.title);
  return (
    <li data-testid="return-line">
      <p className="font-semibold text-ink">
        {t('orders.returnLine', {
          kind: t(`orders.returnKind.${ret.kind}` as MessageKey),
          status: t(`orders.returnStatus.${ret.status}` as MessageKey),
        })}
      </p>
      <p className="truncate text-muted">{titles.join(', ')}</p>
      {ret.pickup && (
        <p className="text-muted">
          {t('orders.returnPickup', { courier: ret.pickup.courier, awb: ret.pickup.awb })}
        </p>
      )}
      {ret.decisionNote && <p className="text-muted">{ret.decisionNote}</p>}
      {ret.exchangeOrderId && (
        <Link href={`/orders/${ret.exchangeOrderId}`} className="font-semibold text-coral">
          {t('orders.exchangeOrder')}
        </Link>
      )}
    </li>
  );
}
