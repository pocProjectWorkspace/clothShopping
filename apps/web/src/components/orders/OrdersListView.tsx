'use client';

import { formatMoney, t } from '@kapda/catalog';
import type { OrderView } from '@kapda/catalog';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { EmptyState } from '@/components/EmptyState';
import { BagIcon } from '@/components/icons';
import { useSession } from '@/lib/auth';
import { fetchOrders } from '@/lib/orders';
import { formatDate } from '@/lib/orders.logic';
import { market } from '@/lib/market';

import { StatusChip } from './StatusChip';

const money = (amount: number) => formatMoney(amount, market.currency);

type State = { kind: 'loading' } | { kind: 'ready'; orders: OrderView[] } | { kind: 'error' };

/** Every order of the signed-in shopper, newest first (ORD-2). */
export function OrdersListView() {
  const session = useSession();
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    if (session.status !== 'signed_in') return;
    let cancelled = false;
    fetchOrders()
      .then((orders) => !cancelled && setState({ kind: 'ready', orders }))
      .catch(() => !cancelled && setState({ kind: 'error' }));
    return () => {
      cancelled = true;
    };
  }, [session.status]);

  if (session.status === 'guest') {
    return (
      <EmptyState
        icon={<BagIcon size={40} />}
        title={t('orders.title')}
        hint={t('orders.signInHint')}
        action={{ href: '/login?next=/orders', label: t('account.signIn') }}
      />
    );
  }
  if (state.kind === 'error') {
    return (
      <EmptyState
        title={t('error.title')}
        hint={t('error.retry')}
        action={{ href: '/orders', label: t('error.retry') }}
      />
    );
  }
  if (session.status === 'unknown' || state.kind === 'loading') {
    return (
      <div className="flex flex-col gap-3 px-4" aria-busy>
        <div className="h-24 animate-pulse rounded-card bg-line" />
        <div className="h-24 animate-pulse rounded-card bg-line" />
      </div>
    );
  }
  if (state.orders.length === 0) {
    return (
      <EmptyState
        icon={<BagIcon size={40} />}
        title={t('orders.empty')}
        hint={t('orders.emptyHint')}
        action={{ href: '/', label: t('orders.shop') }}
      />
    );
  }
  return (
    <ul className="flex flex-col gap-3 px-4 pb-24">
      {state.orders.map((order) => (
        <li key={order.id}>
          <Link
            href={`/orders/${order.id}`}
            aria-label={t('orders.view', { number: order.number })}
            className="block rounded-card border border-line bg-white p-4 active:bg-cream"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-base font-bold text-ink">{order.number}</p>
                <p className="text-xs text-muted">
                  {t('orders.placedOn', { date: formatDate(order.placedAt ?? order.createdAt) })}
                  {' · '}
                  {order.items.length === 1
                    ? t('orders.itemCount')
                    : t('orders.itemsCount', { count: order.items.length })}
                </p>
              </div>
              <StatusChip status={order.status} />
            </div>
            <p className="mt-2 truncate text-sm text-muted">
              {order.items.map((i) => i.title).join(', ')}
            </p>
            <p className="mt-1 text-sm font-semibold text-ink">{money(order.totals.total)}</p>
          </Link>
        </li>
      ))}
    </ul>
  );
}
