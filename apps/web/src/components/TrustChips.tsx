'use client';

import { t } from '@kapda/catalog';

import { useMarketRules } from '@/lib/market-rules';

import { CashIcon, ReturnIcon, TruckIcon } from './icons';

export function TrustChips() {
  const market = useMarketRules();
  const chips = [
    { Icon: TruckIcon, label: t('trust.freeDelivery') },
    ...(market.codAvailable ? [{ Icon: CashIcon, label: t('trust.cod') }] : []),
    { Icon: ReturnIcon, label: t('trust.returns', { days: market.returnWindowDays }) },
  ];
  return (
    <ul className="no-scrollbar flex gap-2 overflow-x-auto px-4">
      {chips.map(({ Icon, label }) => (
        <li
          key={label}
          className="flex shrink-0 items-center gap-1.5 rounded-pill border border-line bg-white px-3 py-2 text-xs font-semibold text-ink"
        >
          <Icon size={16} className="text-success" />
          {label}
        </li>
      ))}
    </ul>
  );
}
