'use client';

import { formatMoney, t } from '@kapda/catalog';
import type { ServiceabilityView } from '@kapda/catalog';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { EmptyState } from '@/components/EmptyState';
import { BagIcon, CashIcon, CheckIcon, PinIcon, UserIcon } from '@/components/icons';
import { PageHeader } from '@/components/PageHeader';
import { ApiError } from '@/lib/api';
import { useSession } from '@/lib/auth';
import { useBag } from '@/lib/bag';
import { fetchAddresses, fetchServiceability, placeOrder } from '@/lib/checkout';
import type { SavedAddress } from '@/lib/checkout';
import { addressSummary, codState, onlinePaymentHint } from '@/lib/checkout.logic';
import { market } from '@/lib/market';
import { useMarketRules } from '@/lib/market-rules';
import { useAccountCartStore } from '@/store/account-cart';

import { AddressForm } from './AddressForm';

const money = (amount: number) => formatMoney(amount, market.currency);

type Addresses =
  { status: 'loading' } | { status: 'ready'; list: SavedAddress[] } | { status: 'error' };
type Delivery =
  | { status: 'idle' | 'loading' }
  | { status: 'ready'; place: ServiceabilityView }
  | { status: 'error' };

function Skeleton() {
  return (
    <div className="flex flex-col gap-3 px-4" aria-busy>
      <div className="h-24 animate-pulse rounded-card bg-line" />
      <div className="h-40 animate-pulse rounded-card bg-line" />
    </div>
  );
}

/**
 * Checkout (CHK-1): pick or add an address, see the delivery window the courier promised, choose
 * how to pay and place the order. Every amount, the delivery date and whether cash on delivery
 * is on come from the API; this screen only asks and shows.
 */
export function CheckoutView() {
  const rules = useMarketRules();
  const router = useRouter();
  const session = useSession();
  const bag = useBag();
  const [addresses, setAddresses] = useState<Addresses>({ status: 'loading' });
  const [adding, setAdding] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [delivery, setDelivery] = useState<Delivery>({ status: 'idle' });
  const [method, setMethod] = useState<'online' | 'cod'>('online');
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One key per visit, minted at the first click so a retry returns the same order, not a second one.
  const idempotencyKey = useRef<string | null>(null);

  const signedIn = session.status === 'signed_in';

  useEffect(() => {
    if (!signedIn) return;
    let cancelled = false;
    fetchAddresses()
      .then((list) => {
        if (cancelled) return;
        setAddresses({ status: 'ready', list });
        setSelectedId((id) => id ?? list.find((a) => a.isDefault)?.id ?? list[0]?.id ?? null);
        if (list.length === 0) setAdding(true);
      })
      .catch(() => !cancelled && setAddresses({ status: 'error' }));
    return () => {
      cancelled = true;
    };
  }, [signedIn]);

  const selected =
    addresses.status === 'ready' ? addresses.list.find((a) => a.id === selectedId) : undefined;

  useEffect(() => {
    if (!selected) {
      setDelivery({ status: 'idle' });
      return;
    }
    let cancelled = false;
    setDelivery({ status: 'loading' });
    fetchServiceability(selected)
      .then((place) => !cancelled && setDelivery({ status: 'ready', place }))
      .catch(() => !cancelled && setDelivery({ status: 'error' }));
    return () => {
      cancelled = true;
    };
  }, [selected]);

  if (session.status === 'unknown' || bag.status === 'loading') {
    return (
      <>
        <PageHeader title={t('checkout.title')} backHref="/bag" />
        <Skeleton />
      </>
    );
  }

  if (!signedIn || !session.user) {
    return (
      <>
        <PageHeader title={t('checkout.title')} backHref="/bag" />
        <EmptyState
          icon={<UserIcon size={40} />}
          title={t('checkout.signInTitle')}
          hint={t('checkout.signInHint')}
          action={{ href: '/login?next=/checkout', label: t('account.signIn') }}
        />
      </>
    );
  }

  if (bag.status === 'empty' || !bag.cart) {
    return (
      <>
        <PageHeader title={t('checkout.title')} backHref="/bag" />
        <EmptyState
          icon={<BagIcon size={40} />}
          title={t('bag.empty')}
          hint={t('checkout.emptyHint')}
          action={{ href: '/', label: t('wishlist.browse') }}
        />
      </>
    );
  }

  const cart = bag.cart;
  const total = cart.totals.total;
  const place = delivery.status === 'ready' ? delivery.place : null;
  const cod = codState(place, total);
  const serviceable = place?.serviceable ?? false;
  const canPlace = Boolean(selected) && serviceable && (method === 'online' || cod.ok) && !placing;

  const submit = async () => {
    if (!selected) return;
    setPlacing(true);
    setError(null);
    try {
      idempotencyKey.current ??= crypto.randomUUID();
      const order = await placeOrder(
        { addressId: selected.id, paymentMethod: method },
        idempotencyKey.current,
      );
      // The bag moved into the order; the next bag read fetches the now-empty account cart.
      useAccountCartStore.getState().reset();
      router.replace(
        order.status === 'pending_payment'
          ? `/checkout/pay/${order.id}`
          : `/orders/${order.id}/success`,
      );
    } catch (err) {
      const code = err instanceof ApiError ? err.body['code'] : undefined;
      if (code === 'sold_out' || code === 'empty_cart') {
        useAccountCartStore.getState().reset();
        setError(t('checkout.soldOut'));
      } else if (code === 'not_serviceable') setError(t('checkout.notServiceable'));
      else if (code === 'cod_unavailable') setError(t('checkout.codUnavailable'));
      else if (code === 'cod_limit' && typeof (err as ApiError).body['maxOrderValue'] === 'number')
        setError(
          t('checkout.codLimit', {
            amount: money((err as ApiError).body['maxOrderValue'] as number),
          }),
        );
      else setError(t('checkout.failed'));
      setPlacing(false);
    }
  };

  const steps = [t('bag.step.bag'), t('bag.step.address'), t('bag.step.payment')];

  return (
    <div
      className="pb-28 md:grid md:grid-cols-[1fr_360px] md:gap-6 md:px-4 md:pb-8"
      aria-busy={placing}
    >
      <div>
        <PageHeader title={t('checkout.title')} backHref="/bag" />
        <ol className="flex items-center gap-2 px-4 pb-4 text-xs font-semibold">
          {steps.map((step, i) => (
            <li key={step} className="flex items-center gap-2">
              <span
                className={`rounded-pill px-3 py-1 ${i >= 1 ? 'bg-ink text-white' : 'border border-line bg-white text-muted'}`}
                aria-current={i === 1 ? 'step' : undefined}
              >
                {i + 1} {step}
              </span>
              {i < steps.length - 1 && <span aria-hidden className="h-px w-5 bg-line" />}
            </li>
          ))}
        </ol>

        <section className="px-4" aria-labelledby="checkout-address">
          <h2 id="checkout-address" className="mb-2 flex items-center gap-2 text-base font-bold">
            <PinIcon size={18} className="text-coral" /> {t('checkout.address')}
          </h2>
          {addresses.status === 'loading' && (
            <div className="h-24 animate-pulse rounded-card bg-line" />
          )}
          {addresses.status === 'error' && (
            <p role="alert" className="text-sm font-semibold text-coral">
              {t('error.retry')}
            </p>
          )}
          {addresses.status === 'ready' && !adding && (
            <div
              role="radiogroup"
              aria-label={t('checkout.address')}
              className="flex flex-col gap-2"
            >
              {addresses.list.map((a) => {
                const checked = a.id === selectedId;
                return (
                  <label
                    key={a.id}
                    className={`flex cursor-pointer gap-3 rounded-card border bg-white p-3 ${checked ? 'border-ink' : 'border-line'}`}
                  >
                    <input
                      type="radio"
                      name="address"
                      value={a.id}
                      checked={checked}
                      onChange={() => setSelectedId(a.id)}
                      className="mt-1 accent-coral"
                      aria-label={`${a.name}, ${addressSummary(a)}`}
                    />
                    <span className="min-w-0 text-sm">
                      <span className="flex items-center gap-2 font-bold text-ink">
                        {a.name}
                        {a.isDefault && (
                          <span className="rounded-pill bg-coral-soft px-2 py-0.5 text-[10px] font-bold text-coral">
                            {t('checkout.default')}
                          </span>
                        )}
                      </span>
                      <span className="block text-muted">{addressSummary(a)}</span>
                    </span>
                  </label>
                );
              })}
              <button
                type="button"
                onClick={() => setAdding(true)}
                className="tap inline-flex items-center justify-center rounded-card border border-dashed border-ink/40 bg-white text-sm font-bold text-ink"
              >
                {t('checkout.addAddress')}
              </button>
            </div>
          )}
          {addresses.status === 'ready' && adding && (
            <div className="rounded-card border border-line bg-white p-3">
              <AddressForm
                defaultPhone={session.user.phone ?? ''}
                onSaved={(saved) => {
                  setAddresses({
                    status: 'ready',
                    list: [saved, ...addresses.list.filter((a) => a.id !== saved.id)],
                  });
                  setSelectedId(saved.id);
                  setAdding(false);
                }}
                {...(addresses.list.length > 0 ? { onCancel: () => setAdding(false) } : {})}
              />
            </div>
          )}
          {selected && (
            <p className="mt-2 text-sm font-semibold" aria-live="polite">
              {delivery.status === 'loading' && (
                <span className="text-muted">{t('checkout.checkingDelivery')}</span>
              )}
              {delivery.status === 'ready' && place?.deliveryWindow && (
                <span className="text-success">
                  {t('checkout.deliveryBy', {
                    from: place.deliveryWindow.from,
                    to: place.deliveryWindow.to,
                  })}
                </span>
              )}
              {delivery.status === 'ready' && !serviceable && (
                <span className="text-coral">{t('checkout.notServiceable')}</span>
              )}
              {delivery.status === 'error' && (
                <span className="text-coral">{t('error.retry')}</span>
              )}
            </p>
          )}
        </section>

        <section className="px-4 pt-6" aria-labelledby="checkout-payment">
          <h2 id="checkout-payment" className="mb-2 flex items-center gap-2 text-base font-bold">
            <CashIcon size={18} className="text-coral" /> {t('checkout.payment')}
          </h2>
          <div role="radiogroup" aria-label={t('checkout.payment')} className="flex flex-col gap-2">
            <PaymentOption
              label={t('checkout.payOnline')}
              hint={onlinePaymentHint(rules.onlinePaymentMethods)}
              value="online"
              current={method}
              onSelect={setMethod}
            />
            <PaymentOption
              label={t('checkout.cod')}
              hint={
                cod.ok
                  ? t('checkout.codHint')
                  : cod.reason === 'limit' && cod.max !== null
                    ? t('checkout.codLimit', { amount: money(cod.max) })
                    : t('checkout.codUnavailable')
              }
              value="cod"
              current={method}
              onSelect={setMethod}
              disabled={!cod.ok}
            />
          </div>
        </section>
      </div>

      <section className="px-4 pt-6 md:pt-14">
        <div className="rounded-card border border-line bg-white p-4">
          <h2 className="mb-3 text-base font-bold">{t('checkout.summary')}</h2>
          <ul className="mb-3 flex flex-col gap-1 text-sm">
            {cart.lines.map((line) => (
              <li key={line.variantId} className="flex justify-between gap-3">
                <span className="truncate text-muted">
                  {line.quantity} × {line.title} · {line.size}
                </span>
                <span className="font-semibold">{money(line.lineTotal)}</span>
              </li>
            ))}
          </ul>
          <dl className="flex flex-col gap-2 border-t border-line pt-3 text-sm">
            <Row label={t('bag.totalMrp')} value={money(cart.totals.totalMrp)} />
            <Row
              label={t('bag.discountOnMrp')}
              value={`-${money(cart.totals.productDiscount)}`}
              tone="success"
            />
            {cart.coupon?.applied && (
              <Row
                label={t('bag.coupon', { code: cart.coupon.code })}
                value={`-${money(cart.totals.couponDiscount)}`}
                tone="success"
              />
            )}
            <Row
              label={t('bag.delivery')}
              value={cart.totals.deliveryFee === 0 ? t('bag.free') : money(cart.totals.deliveryFee)}
              tone={cart.totals.deliveryFee === 0 ? 'success' : undefined}
            />
            <div className="mt-1 flex items-center justify-between border-t border-line pt-3 text-base font-extrabold">
              <dt>{t('bag.orderTotal')}</dt>
              <dd data-testid="order-total">{money(total)}</dd>
            </div>
          </dl>
        </div>

        {error && (
          <p role="alert" className="mt-3 text-sm font-semibold text-coral">
            {error}{' '}
            {error === t('checkout.soldOut') && (
              <a href="/bag" className="underline">
                {t('checkout.backToBag')}
              </a>
            )}
          </p>
        )}

        <p className="mt-3 text-xs text-muted">
          {t('checkout.agree')}{' '}
          <Link href="/legal/terms" className="font-bold text-ink">
            {t('legal.terms')}
          </Link>{' '}
          {t('checkout.agreeAnd')}{' '}
          <Link href="/legal/returns" className="font-bold text-ink">
            {t('legal.returns')}
          </Link>
          .
        </p>

        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white p-3 shadow-sticky md:static md:mt-4 md:border-0 md:bg-transparent md:p-0 md:shadow-none">
          <div className="mx-auto flex max-w-md items-center justify-between gap-3 md:max-w-none">
            <p className="text-lg font-extrabold leading-tight">{money(total)}</p>
            <button
              type="button"
              disabled={!canPlace}
              onClick={submit}
              className="tap inline-flex items-center rounded-pill bg-coral px-8 font-bold text-white disabled:opacity-50"
            >
              {placing
                ? t('checkout.placing')
                : method === 'cod'
                  ? t('checkout.placeOrder')
                  : t('checkout.payAmount', { amount: money(total) })}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

function PaymentOption({
  label,
  hint,
  value,
  current,
  onSelect,
  disabled = false,
}: {
  label: string;
  hint: string;
  value: 'online' | 'cod';
  current: 'online' | 'cod';
  onSelect: (value: 'online' | 'cod') => void;
  disabled?: boolean;
}) {
  const checked = current === value;
  return (
    <label
      className={`flex items-center gap-3 rounded-card border bg-white p-3 ${checked ? 'border-ink' : 'border-line'} ${disabled ? 'opacity-60' : 'cursor-pointer'}`}
    >
      <input
        type="radio"
        name="payment"
        value={value}
        checked={checked}
        disabled={disabled}
        onChange={() => onSelect(value)}
        className="accent-coral"
      />
      <span className="flex-1 text-sm">
        <span className="block font-bold text-ink">{label}</span>
        <span className="block text-muted">{hint}</span>
      </span>
      {checked && <CheckIcon size={18} className="text-success" />}
    </label>
  );
}

function Row({ label, value, tone }: { label: string; value: string; tone?: 'success' }) {
  return (
    <div className="flex items-center justify-between">
      <dt className="text-muted">{label}</dt>
      <dd className={`font-semibold ${tone === 'success' ? 'text-success' : 'text-ink'}`}>
        {value}
      </dd>
    </div>
  );
}
