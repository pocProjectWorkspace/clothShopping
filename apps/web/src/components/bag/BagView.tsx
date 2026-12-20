'use client';

import { discountPercent, formatMoney, t } from '@kapda/catalog';
import Image from 'next/image';
import Link from 'next/link';

import { EmptyState } from '@/components/EmptyState';
import { BagIcon, MinusIcon, PlusIcon } from '@/components/icons';
import { PageHeader } from '@/components/PageHeader';
import { usePricedCart } from '@/lib/cart';
import { useHydrated } from '@/lib/hydration';
import { market } from '@/lib/market';
import { useBagStore } from '@/store/bag';
import { MAX_QUANTITY } from '@/store/bag.logic';

import { CouponBox } from './CouponBox';

const money = (amount: number) => formatMoney(amount, market.currency);

function Skeleton() {
  return (
    <div className="px-4">
      <div className="h-40 animate-pulse rounded-card bg-line" />
    </div>
  );
}

/** The bag. Items live on the device; every price, discount, fee and total comes from the API. */
export function BagView() {
  const hydrated = useHydrated();
  const items = useBagStore((s) => s.items);
  const couponCode = useBagStore((s) => s.couponCode);
  const setQuantity = useBagStore((s) => s.setQuantity);
  const remove = useBagStore((s) => s.remove);
  const removeMany = useBagStore((s) => s.removeMany);
  const state = usePricedCart(items, couponCode, hydrated, removeMany);

  if (!hydrated || (items.length > 0 && state.status === 'loading' && !state.cart)) {
    return (
      <>
        <PageHeader title={t('bag.title')} backHref="/" />
        <Skeleton />
      </>
    );
  }

  if (items.length === 0) {
    return (
      <>
        <PageHeader title={t('bag.title')} backHref="/" />
        <EmptyState
          icon={<BagIcon size={40} />}
          title={t('bag.empty')}
          hint={t('bag.emptyHint')}
          action={{ href: '/', label: t('wishlist.browse') }}
        />
      </>
    );
  }

  if (state.status === 'error' || state.status === 'idle') {
    return (
      <>
        <PageHeader title={t('bag.title')} backHref="/" />
        <EmptyState title={t('error.title')} hint={t('error.retry')} />
      </>
    );
  }

  const cart = state.cart!;
  const busy = state.status === 'loading';
  const { totals, lines } = cart;
  const count = totals.itemCount;
  const toFreeDelivery = market.freeDeliveryThreshold - (totals.subtotal - totals.couponDiscount);
  const steps = [t('bag.step.bag'), t('bag.step.address'), t('bag.step.payment')];

  return (
    <div
      className="pb-24 md:grid md:grid-cols-[1fr_360px] md:gap-6 md:px-4 md:pb-8"
      aria-busy={busy}
    >
      <div>
        <PageHeader
          title={t('bag.title')}
          backHref="/"
          trailing={
            <span className="text-sm text-muted">
              {count === 1 ? t('bag.item') : t('bag.items', { count })}
            </span>
          }
        />

        <ol className="flex items-center gap-2 px-4 pb-4 text-xs font-semibold">
          {steps.map((step, i) => (
            <li key={step} className="flex items-center gap-2">
              <span
                className={`rounded-pill px-3 py-1 ${
                  i === 0 ? 'bg-ink text-white' : 'border border-line bg-white text-muted'
                }`}
                aria-current={i === 0 ? 'step' : undefined}
              >
                {i + 1} {step}
              </span>
              {i < steps.length - 1 && <span aria-hidden className="h-px w-5 bg-line" />}
            </li>
          ))}
        </ol>

        <ul className="flex flex-col gap-3 px-4">
          {lines.map((line) => (
            <li
              key={line.variantId}
              className="flex gap-3 rounded-card border border-line bg-white p-3"
            >
              <Link
                href={`/p/${line.productSlug}`}
                className="relative block h-28 w-20 shrink-0 overflow-hidden rounded-lg bg-coral-soft"
              >
                <Image
                  src={line.image.src}
                  alt={line.image.alt}
                  fill
                  sizes="80px"
                  className="object-cover"
                />
              </Link>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <Link
                  href={`/p/${line.productSlug}`}
                  className="truncate text-sm font-bold text-ink"
                >
                  {line.title}
                </Link>
                <p className="text-xs text-muted">
                  {t('bag.size', { size: line.size })} · {line.colour}
                </p>
                <p className="flex items-baseline gap-2 text-sm">
                  <span className="font-extrabold">{money(line.unitPrice)}</span>
                  <span className="text-muted line-through">{money(line.unitMrp)}</span>
                  <span className="font-bold text-success">
                    {t('product.off', { percent: discountPercent(line.unitPrice, line.unitMrp) })}
                  </span>
                </p>
                <div className="mt-1 flex items-center gap-3">
                  <div
                    className="inline-flex items-center rounded-pill border border-line"
                    role="group"
                    aria-label={`${t('bag.quantity')}, ${line.title}`}
                  >
                    <button
                      type="button"
                      aria-label={t('bag.decrease')}
                      onClick={() => setQuantity(line.variantId, line.quantity - 1)}
                      className="tap inline-flex items-center justify-center text-ink"
                    >
                      <MinusIcon size={16} />
                    </button>
                    <span className="min-w-6 text-center text-sm font-bold">{line.quantity}</span>
                    <button
                      type="button"
                      aria-label={t('bag.increase')}
                      disabled={line.quantity >= MAX_QUANTITY}
                      onClick={() => setQuantity(line.variantId, line.quantity + 1)}
                      className="tap inline-flex items-center justify-center text-ink disabled:opacity-40"
                    >
                      <PlusIcon size={16} />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => remove(line.variantId)}
                    className="tap text-xs font-bold text-muted"
                  >
                    {t('bag.remove')}
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>

        <section className="px-4 pt-4">
          <CouponBox
            outcome={cart.coupon}
            currency={totals.currency}
            subtotal={totals.subtotal}
            busy={busy}
          />
          {toFreeDelivery > 0 && totals.deliveryFee > 0 && (
            <p className="mt-2 text-xs font-semibold text-success">
              {t('bag.freeDeliveryUnlock', { amount: money(toFreeDelivery) })}
            </p>
          )}
        </section>
      </div>

      <section className="px-4 pt-4 md:pt-14">
        <div className="rounded-card border border-line bg-white p-4">
          <h2 className="mb-3 text-base font-bold">{t('bag.priceDetails')}</h2>
          <dl className="flex flex-col gap-2 text-sm">
            <Row label={t('bag.totalMrp')} value={money(totals.totalMrp)} />
            <Row
              label={t('bag.discountOnMrp')}
              value={`-${money(totals.productDiscount)}`}
              tone="success"
            />
            {cart.coupon?.applied && (
              <Row
                label={t('bag.coupon', { code: cart.coupon.code })}
                value={`-${money(totals.couponDiscount)}`}
                tone="success"
              />
            )}
            <Row
              label={t('bag.delivery')}
              value={totals.deliveryFee === 0 ? t('bag.free') : money(totals.deliveryFee)}
              tone={totals.deliveryFee === 0 ? 'success' : undefined}
            />
            <div className="mt-1 flex items-center justify-between border-t border-line pt-3 text-base font-extrabold">
              <dt>{t('bag.orderTotal')}</dt>
              <dd data-testid="order-total">{money(totals.total)}</dd>
            </div>
          </dl>
        </div>

        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white p-3 shadow-sticky md:static md:mt-4 md:border-0 md:bg-transparent md:p-0 md:shadow-none">
          <div className="mx-auto flex max-w-md items-center justify-between gap-3 md:max-w-none">
            <div>
              <p className="text-lg font-extrabold leading-tight">{money(totals.total)}</p>
              <p className="text-xs font-semibold text-success">
                {t('bag.youSave', { amount: money(totals.savings) })}
              </p>
            </div>
            <Link
              href="/checkout"
              className="tap inline-flex items-center rounded-pill bg-coral px-8 font-bold text-white"
            >
              {t('bag.continue')}
            </Link>
          </div>
        </div>
      </section>
    </div>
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
