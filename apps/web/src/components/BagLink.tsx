'use client';

import { t } from '@kapda/catalog';
import Link from 'next/link';

import { useHydrated } from '@/lib/hydration';
import { bagCount, useBagStore } from '@/store/bag';

import { BagIcon } from './icons';

export function BagLink() {
  const hydrated = useHydrated();
  const count = useBagStore((s) => bagCount(s.items));
  const shown = hydrated ? count : 0;
  const label = shown === 1 ? t('bag.item') : t('bag.items', { count: shown });
  return (
    <Link
      href="/bag"
      aria-label={`${t('nav.bag')}, ${label}`}
      className="tap relative inline-flex items-center justify-center rounded-full bg-white text-ink shadow-card"
    >
      <BagIcon />
      {shown > 0 && (
        <span
          aria-hidden
          className="absolute -top-1 -end-1 min-w-5 rounded-pill bg-coral px-1 text-center text-xs font-bold text-white"
        >
          {shown}
        </span>
      )}
    </Link>
  );
}
