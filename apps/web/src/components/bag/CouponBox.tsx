'use client';

import { formatMoney, t } from '@kapda/catalog';
import type { BagTotals, CouponRule } from '@kapda/catalog';
import { useState } from 'react';

import { TagIcon } from '@/components/icons';
import { findCoupon } from '@/lib/catalogue';
import { market } from '@/lib/market';
import { useBagStore } from '@/store/bag';

const money = (amount: number) => formatMoney(amount, market.currency);

export function CouponBox({ rule, totals }: { rule: CouponRule | null; totals: BagTotals }) {
  const applyCoupon = useBagStore((s) => s.applyCoupon);
  const removeCoupon = useBagStore((s) => s.removeCoupon);
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (rule && totals.couponApplied) {
    return (
      <div className="flex items-center justify-between rounded-card border border-coral/30 bg-coral-soft px-3 py-3 text-sm font-bold text-coral">
        <span className="flex items-center gap-2">
          <TagIcon size={18} />
          {t('bag.couponApplied', { code: rule.code, amount: money(totals.couponDiscount) })}
        </span>
        <button type="button" onClick={removeCoupon} className="tap font-semibold text-ink">
          {t('bag.couponRemove')}
        </button>
      </div>
    );
  }

  if (rule) {
    return (
      <div className="flex items-center justify-between rounded-card border border-line bg-white px-3 py-3 text-sm text-ink">
        <span>
          {t('bag.couponBelowMin', {
            amount: money(rule.minOrder - totals.subtotal),
            code: rule.code,
          })}
        </span>
        <button type="button" onClick={removeCoupon} className="tap font-semibold text-muted">
          {t('bag.couponRemove')}
        </button>
      </div>
    );
  }

  if (!open) {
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
        const found = findCoupon(input);
        if (!found) {
          setError(t('bag.couponInvalid'));
          return;
        }
        applyCoupon(found.code);
        setOpen(false);
        setInput('');
        setError(null);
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
        <button type="submit" className="tap rounded-pill bg-ink px-4 text-sm font-bold text-white">
          {t('bag.couponApply')}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-xs font-semibold text-coral">
          {error}
        </p>
      )}
    </form>
  );
}
