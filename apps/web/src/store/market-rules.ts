'use client';

import { marketView, markets } from '@kapda/catalog';
import type { MarketView } from '@kapda/catalog';
import { create } from 'zustand';

import { apiFetch } from '@/lib/api';
import { marketCode } from '@/lib/market';

interface MarketRulesState {
  /** The static rules paint first; `load()` replaces them with the API's market record. */
  rules: MarketView;
  loaded: boolean;
  load: () => Promise<void>;
}

/**
 * The market's rules as the API states them (fees, delivery days, COD, return window, payment
 * methods). A store rather than React context on purpose: a context value changing above a
 * Suspense boundary whose server HTML is still streaming makes React client-render that boundary,
 * and the late server HTML then lands beside it. A store update re-renders only its subscribers.
 */
export const useMarketRulesStore = create<MarketRulesState>()((set, get) => ({
  rules: marketView(markets[marketCode]),
  loaded: false,
  load: async () => {
    if (get().loaded) return;
    try {
      const view = await apiFetch<MarketView>('/v1/market');
      if (view.code === marketCode) set({ rules: view, loaded: true });
    } catch {
      // The static rules stand until the next page load.
    }
  },
}));
