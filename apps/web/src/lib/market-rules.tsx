'use client';

import type { MarketView } from '@kapda/catalog';
import { useEffect } from 'react';

import { useMarketRulesStore } from '@/store/market-rules';

/** Mounted once in the root layout; asks the API for the market's rules after hydration. */
export function MarketRulesLoader() {
  const load = useMarketRulesStore((s) => s.load);
  useEffect(() => {
    void load();
  }, [load]);
  return null;
}

/** The market's rules as the API states them (fees, delivery days, COD, return window, payment methods). */
export function useMarketRules(): MarketView {
  return useMarketRulesStore((s) => s.rules);
}
