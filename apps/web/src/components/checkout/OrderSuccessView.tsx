'use client';

import { formatMoney, t } from '@kapda/catalog';
import type { OrderView } from '@kapda/catalog';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { EmptyState } from '@/components/EmptyState';
import { CheckIcon } from '@/components/icons';
import { PageHeader } from '@/components/PageHeader';
import { useSession } from '@/lib/auth';
import { fetchOrder } from '@/lib/checkout';
import { market } from '@/lib/market';

const money = (amount: number) => formatMoney(amount, market.currency);

type State = { kind: 'loading' } | { kind: 'ready'; order: OrderView } | { kind: 'missing' };

/** Confirmation after checkout: number, delivery window and what was (or will be) paid. */
export function OrderSuccessView({ orderId }: { orderId: string }) {
  const session = useSession();
  const [state, setState] = useState<State>({ kind: 'loading' });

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

  if (session.status === 'guest') {
    return (
      <>
        <PageHeader title={t('success.title')} backHref="/" />
        <EmptyState
          title={t('checkout.signInTitle')}
          hint={t('account.signInHint')}
          action={{ href: `/login?next=/orders/${orderId}/success`, label: t('account.signIn') }}
        />
      </>
    );
  }

  if (state.kind === 'missing') {
    return (
      <>
        <PageHeader title={t('success.title')} backHref="/" />
        <EmptyState
          title={t('success.notFound')}
          hint={t('error.retry')}
          action={{ href: '/', label: t('success.continue') }}
        />
      </>
    );
  }

  if (state.kind === 'loading') {
    return (
      <>
        <PageHeader title={t('success.title')} backHref="/" />
        <div className="px-4" aria-busy>
          <div className="h-40 animate-pulse rounded-card bg-line" />
        </div>
      </>
    );
  }

  const { order } = state;
  return (
    <>
      <PageHeader title={t('success.title')} backHref="/" />
      <section className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 pt-4 text-center">
        <span className="inline-flex size-16 items-center justify-center rounded-full bg-success text-white">
          <CheckIcon size={32} />
        </span>
        <h2 className="text-xl font-extrabold text-ink">{t('success.thanks')}</h2>
        <p className="text-base font-bold text-ink" data-testid="order-number">
          {t('success.orderNumber', { number: order.number })}
        </p>
        {order.expectedDelivery && (
          <p className="text-sm font-semibold text-success">
            {t('success.deliveryBy', {
              from: order.expectedDelivery.from,
              to: order.expectedDelivery.to,
            })}
          </p>
        )}
        <p className="text-sm text-muted">
          {order.paymentMethod === 'cod'
            ? t('success.codNote', { amount: money(order.totals.total) })
            : t('success.paidNote', { amount: money(order.totals.total) })}
        </p>
        <ul className="w-full rounded-card border border-line bg-white p-3 text-left text-sm">
          {order.items.map((item) => (
            <li key={item.id} className="flex justify-between gap-3 py-1">
              <span className="truncate text-muted">
                {item.quantity} × {item.title} · {item.size}
              </span>
              <span className="font-semibold">{money(item.unitPrice * item.quantity)}</span>
            </li>
          ))}
        </ul>
        <Link
          href="/"
          className="tap inline-flex items-center rounded-pill bg-coral px-8 font-bold text-white"
        >
          {t('success.continue')}
        </Link>
      </section>
    </>
  );
}
