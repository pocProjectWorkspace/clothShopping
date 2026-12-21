'use client';

import { formatMoney, t } from '@kapda/catalog';
import type { CouponOutcome, Currency } from '@kapda/catalog';
import { useState } from 'react';

import { TagIcon } from '@/components/icons';

/**
 * Coupon entry. The server decides whether a code exists and applies; this only shows the
 * outcome it returned with the priced cart.
 */
export function CouponBox({
  outcome,
  currency,
  subtotal,
  busy,
  applyCoupon,
  removeCoupon,
}: {
  outcome: CouponOutcome | null;
  currency: Currency;
  /** Server subtotal, used only to say how much more unlocks a coupon. */
  subtotal: number;
  busy: boolean;
  applyCoupon: (code: string) => void;
  removeCoupon: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const money = (amount: number) => formatMoney(amount, currency);

  if (outcome?.applied) {
    return (
      <div className="flex items-center justify-between rounded-card border border-coral/30 bg-coral-soft px-3 py-3 text-sm font-bold text-coral">
        <span className="flex items-center gap-2">
          <TagIcon size={18} />
          {t('bag.couponApplied', { code: outcome.code, amount: money(outcome.discount) })}
        </span>
        <button type="button" onClick={removeCoupon} className="tap font-semibold text-ink">
          {t('bag.couponRemove')}
        </button>
      </div>
    );
  }

  if (outcome && outcome.reason === 'below_min_order') {
    return (
      <div className="flex items-center justify-between rounded-card border border-line bg-white px-3 py-3 text-sm text-ink">
        <span>
          {t('bag.couponBelowMin', {
            amount: money(Math.max(0, outcome.minOrder - subtotal)),
            code: outcome.code,
          })}
        </span>
        <button type="button" onClick={removeCoupon} className="tap font-semibold text-muted">
          {t('bag.couponRemove')}
        </button>
      </div>
    );
  }

  // Below-minimum was handled above; what is left is a code the server turned down outright.
  const refused = outcome !== null && !outcome.applied ? outcome : null;
  const invalid = refused !== null;

  if (!open && !invalid) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="tap flex w-full items-center gap-2 rounded-card border border-line bg-white px-3 text-sm font-bold text-ink"
      >
        <TagIcon size={18} className="text-coral" />
        {t('bag.couponAdd')}
      </button>
    );
  }

  return (
    <form
      className="flex flex-col gap-2 rounded-card border border-line bg-white p-3"
      onSubmit={(e) => {
        e.preventDefault();
        const code = input.trim();
        if (!code) return;
        applyCoupon(code);
        setOpen(false);
        setInput('');
      }}
    >
      <div className="flex gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={t('bag.couponPlaceholder')}
          aria-label={t('bag.couponPlaceholder')}
          autoFocus
          className="tap w-full rounded-lg border border-line px-3 text-sm uppercase"
        />
        <button
          type="submit"
          disabled={busy}
          className="tap rounded-pill bg-ink px-4 text-sm font-bold text-white disabled:opacity-60"
        >
          {t('bag.couponApply')}
        </button>
      </div>
      {refused && (
        <p role="alert" className="text-xs font-semibold text-coral">
          {refused.reason === 'expired'
            ? t('bag.couponExpired', { code: refused.code })
            : refused.reason === 'limit_reached'
              ? t('bag.couponLimit', { code: refused.code })
              : t('bag.couponInvalid')}
        </p>
      )}
    </form>
  );
}
