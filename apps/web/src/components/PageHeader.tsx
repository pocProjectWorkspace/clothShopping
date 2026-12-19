'use client';

import { t } from '@kapda/catalog';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';

import { BackIcon } from './icons';

export function PageHeader({
  title,
  trailing,
  backHref,
}: {
  title: ReactNode;
  trailing?: ReactNode;
  backHref?: string;
}) {
  const router = useRouter();
  return (
    <header className="sticky top-0 z-20 flex items-center gap-2 bg-cream/95 px-2 py-2 backdrop-blur md:static">
      <button
        type="button"
        aria-label={t('nav.back')}
        onClick={() => (backHref ? router.push(backHref) : router.back())}
        className="tap inline-flex items-center justify-center rounded-full text-ink"
      >
        <BackIcon />
      </button>
      <h1 className="flex-1 truncate text-lg font-extrabold text-ink">{title}</h1>
      {trailing}
    </header>
  );
}
