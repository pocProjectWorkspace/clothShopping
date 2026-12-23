'use client';

import { t } from '@kapda/catalog';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';

import { BagIcon, CheckIcon, ShareIcon } from '@/components/icons';
import { useBag } from '@/lib/bag';

export interface VariantOption {
  id: string;
  size: string;
  inStock: boolean;
  amount: number;
  mrp: number;
  discountPercent: number;
}

export function ProductActions({
  productSlug,
  title,
  variants,
  trueToSizePct,
  sizeChart,
}: {
  productSlug: string;
  title: string;
  variants: VariantOption[];
  trueToSizePct: number;
  sizeChart: ReactNode;
}) {
  const { add } = useBag();
  const [selected, setSelected] = useState<string | null>(
    variants.length === 1 && variants[0]!.inStock ? variants[0]!.id : null,
  );
  const [hint, setHint] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [chartOpen, setChartOpen] = useState(false);

  useEffect(() => {
    if (!status) return;
    const timer = setTimeout(() => setStatus(null), 1800);
    return () => clearTimeout(timer);
  }, [status]);

  const onAdd = () => {
    if (!selected) {
      setHint(t('product.chooseSizeFirst'));
      return;
    }
    add(selected);
    setStatus(t('product.addedToBag'));
  };

  const onShare = async () => {
    const url = `${window.location.origin}/p/${productSlug}`;
    try {
      if (navigator.share) {
        await navigator.share({ title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setStatus(t('product.shareCopied'));
    } catch {
      /* the shopper dismissed the share sheet */
    }
  };

  return (
    <>
      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-base font-bold">{t('product.selectSize')}</h2>
          {sizeChart && (
            <button
              type="button"
              aria-expanded={chartOpen}
              onClick={() => setChartOpen((o) => !o)}
              className="tap text-sm font-bold text-coral"
            >
              {t('product.sizeChart')}
            </button>
          )}
        </div>
        <div
          className="flex flex-wrap gap-2"
          role="radiogroup"
          aria-label={t('product.selectSize')}
        >
          {variants.map((v) => {
            const on = selected === v.id;
            return (
              <label
                key={v.id}
                className={`tap relative inline-flex items-center justify-center rounded-card border px-4 text-sm font-bold transition-colors ${
                  v.inStock ? 'cursor-pointer' : 'cursor-not-allowed text-muted line-through'
                } ${on ? 'border-coral bg-coral-soft text-coral' : 'border-line bg-white'}`}
              >
                <input
                  type="radio"
                  name="size"
                  value={v.id}
                  checked={on}
                  disabled={!v.inStock}
                  onChange={() => {
                    setSelected(v.id);
                    setHint(null);
                  }}
                  aria-label={v.inStock ? v.size : t('product.sizeSoldOut', { size: v.size })}
                  className="absolute inset-0 cursor-pointer appearance-none opacity-0"
                />
                {v.size}
              </label>
            );
          })}
        </div>
        {hint && (
          <p role="alert" className="mt-2 text-sm font-semibold text-coral">
            {hint}
          </p>
        )}
        {chartOpen && <div className="mt-3">{sizeChart}</div>}
        <p className="mt-3 flex items-center gap-1.5 text-sm text-success">
          <CheckIcon size={16} />
          {t('product.trueToSize', { percent: trueToSizePct })}
        </p>
      </section>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white p-3 shadow-sticky md:static md:border-0 md:bg-transparent md:p-0 md:shadow-none">
        <div className="mx-auto flex max-w-md gap-3 md:max-w-none">
          <button
            type="button"
            onClick={onShare}
            className="tap inline-flex flex-1 items-center justify-center gap-2 rounded-pill border-2 border-ink bg-white font-bold text-ink"
          >
            <ShareIcon size={18} />
            {t('product.share')}
          </button>
          <button
            type="button"
            onClick={onAdd}
            className="tap inline-flex flex-[1.3] items-center justify-center gap-2 rounded-pill bg-coral font-bold text-white transition-transform active:scale-95"
          >
            <BagIcon size={18} />
            {t('product.addToBag')}
          </button>
        </div>
        <p aria-live="polite" className="sr-only">
          {status}
        </p>
        {status && (
          <div
            aria-hidden
            className="pointer-events-none fixed inset-x-0 bottom-24 flex justify-center"
          >
            <span className="rounded-pill bg-ink px-4 py-2 text-sm font-semibold text-white shadow-card">
              {status}
            </span>
          </div>
        )}
      </div>
    </>
  );
}
