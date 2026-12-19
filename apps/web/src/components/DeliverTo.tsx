'use client';

import { t } from '@kapda/catalog';

import { market } from '@/lib/market';

import { PinIcon } from './icons';

export function DeliverTo() {
  return (
    <p className="flex items-center gap-1 text-xs font-medium text-muted">
      <PinIcon size={14} className="text-coral" />
      {t('home.deliverTo', { place: market.defaultLocation })}
    </p>
  );
}
