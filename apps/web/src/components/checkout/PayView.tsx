'use client';

import { formatMoney, t } from '@kapda/catalog';
import type { OrderView, PaymentIntentView } from '@kapda/catalog';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { useSession } from '@/lib/auth';
import { captureFakePayment, fetchOrder, startPayment } from '@/lib/checkout';
import { PAY_POLL_INTERVAL_MS, PAY_POLL_LIMIT_MS } from '@/lib/checkout.logic';
import { market } from '@/lib/market';

const money = (amount: number) => formatMoney(amount, market.currency);

type State =
  | { kind: 'loading' }
  | { kind: 'ready'; order: OrderView; intent: PaymentIntentView }
  | { kind: 'waiting'; order: OrderView }
  | { kind: 'failed'; order: OrderView | null }
  | { kind: 'missing' };

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

/**
 * Pays an order that is waiting for payment (CHK-2). The API opens the gateway order and the
 * gateway's webhook places the order; this page only hands the shopper to the gateway, then
 * asks the API until the order is placed.
 */
export function PayView({ orderId }: { orderId: string }) {
  const router = useRouter();
  const session = useSession();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const pollUntil = useRef(0);

  useEffect(() => {
    if (session.status !== 'signed_in') return;
    let cancelled = false;
    (async () => {
      try {
        const order = await fetchOrder(orderId);
        if (order.status !== 'pending_payment') {
          router.replace(`/orders/${orderId}/success`);
          return;
        }
        const intent = await startPayment(orderId);
        if (!cancelled) setState({ kind: 'ready', order, intent });
      } catch {
        if (!cancelled) setState({ kind: 'missing' });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [session.status, orderId, router, attempt]);

  useEffect(() => {
    if (state.kind !== 'waiting') return;
    let cancelled = false;
    const tick = async () => {
      try {
        const order = await fetchOrder(orderId);
        if (cancelled) return;
        if (order.status === 'placed') {
          router.replace(`/orders/${orderId}/success`);
          return;
        }
      } catch {
        // Keep polling until the limit; a blip must not fail a payment that went through.
      }
      if (Date.now() > pollUntil.current) {
        setState({ kind: 'failed', order: state.order });
        return;
      }
      setTimeout(tick, PAY_POLL_INTERVAL_MS);
    };
    void tick();
    return () => {
      cancelled = true;
    };
  }, [state, orderId, router]);

  const startWaiting = (order: OrderView) => {
    pollUntil.current = Date.now() + PAY_POLL_LIMIT_MS;
    setState({ kind: 'waiting', order });
  };

  const pay = async () => {
    if (state.kind !== 'ready') return;
    const { intent, order } = state;
    if (intent.provider === 'fake') {
      startWaiting(order);
      try {
        await captureFakePayment(intent.providerOrderId);
      } catch {
        setState({ kind: 'failed', order });
      }
      return;
    }
    if (intent.provider === 'razorpay') {
      await loadScript('https://checkout.razorpay.com/v1/checkout.js');
      if (!window.Razorpay) {
        setState({ kind: 'failed', order });
        return;
      }
      new window.Razorpay({
        key: intent.client['keyId'],
        order_id: intent.client['razorpayOrderId'],
        amount: intent.amount,
        currency: intent.currency,
        name: t('brand.name'),
        description: order.number,
        handler: () => startWaiting(order),
        modal: { ondismiss: () => setState({ kind: 'failed', order }) },
      }).open();
      return;
    }
    const url = intent.client['checkoutUrl'];
    if (url) window.location.assign(url);
  };

  if (session.status === 'guest') {
    return (
      <>
        <PageHeader title={t('pay.title')} backHref="/bag" />
        <EmptyState
          title={t('checkout.signInTitle')}
          hint={t('checkout.signInHint')}
          action={{ href: `/login?next=/checkout/pay/${orderId}`, label: t('account.signIn') }}
        />
      </>
    );
  }

  if (state.kind === 'missing') {
    return (
      <>
        <PageHeader title={t('pay.title')} backHref="/bag" />
        <EmptyState
          title={t('success.notFound')}
          hint={t('error.retry')}
          action={{ href: '/bag', label: t('checkout.backToBag') }}
        />
      </>
    );
  }

  return (
    <>
      <PageHeader title={t('pay.title')} backHref="/bag" />
      <section className="mx-auto flex max-w-md flex-col gap-4 px-4" aria-live="polite">
        {(state.kind === 'loading' || session.status === 'unknown') && (
          <p className="text-sm text-muted">{t('pay.preparing')}</p>
        )}
        {state.kind === 'ready' && (
          <div className="rounded-card border border-line bg-white p-4">
            <p className="text-sm text-muted">
              {t('success.orderNumber', { number: state.order.number })}
            </p>
            <p className="mt-1 text-2xl font-extrabold">{money(state.order.totals.total)}</p>
            {state.intent.provider === 'fake' && (
              <p className="mt-3 rounded-card bg-coral-soft p-3 text-xs text-ink">
                <span className="font-bold">{t('pay.testGateway')}</span> ·{' '}
                {t('pay.testGatewayHint')}
              </p>
            )}
            <button
              type="button"
              onClick={pay}
              className="tap mt-4 inline-flex w-full items-center justify-center rounded-pill bg-coral font-bold text-white"
            >
              {state.intent.provider === 'uae_gateway'
                ? t('pay.openGateway')
                : t('pay.confirm', { amount: money(state.order.totals.total) })}
            </button>
          </div>
        )}
        {state.kind === 'waiting' && (
          <div className="rounded-card border border-line bg-white p-4" aria-busy>
            <p className="text-sm font-semibold text-ink">{t('pay.waiting')}</p>
            <div className="mt-3 h-2 animate-pulse rounded-pill bg-coral-soft" />
          </div>
        )}
        {state.kind === 'failed' && (
          <div className="rounded-card border border-line bg-white p-4">
            <p role="alert" className="text-sm font-semibold text-coral">
              {t('pay.failed')}
            </p>
            <button
              type="button"
              onClick={() => {
                setState({ kind: 'loading' });
                setAttempt((n) => n + 1);
              }}
              className="tap mt-3 inline-flex w-full items-center justify-center rounded-pill border-2 border-ink bg-white font-bold text-ink"
            >
              {t('pay.retry')}
            </button>
          </div>
        )}
      </section>
    </>
  );
}

function loadScript(src: string): Promise<void> {
  return new Promise((resolve) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const script = document.createElement('script');
    script.src = src;
    script.onload = () => resolve();
    script.onerror = () => resolve();
    document.body.appendChild(script);
  });
}
