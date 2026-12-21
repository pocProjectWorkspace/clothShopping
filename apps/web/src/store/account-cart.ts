'use client';

import type { CartView } from '@kapda/catalog';
import { create } from 'zustand';

export type AccountCartStatus = 'idle' | 'loading' | 'ready' | 'error';

interface AccountCartState {
  status: AccountCartStatus;
  /** The last priced cart the API returned for the signed-in shopper. Never persisted. */
  cart: CartView | null;
  /** True while a change is in flight; the previous cart stays on screen. */
  busy: boolean;
  start: () => void;
  receive: (cart: CartView) => void;
  fail: () => void;
  setBusy: (busy: boolean) => void;
  reset: () => void;
}

export const useAccountCartStore = create<AccountCartState>()((set) => ({
  status: 'idle',
  cart: null,
  busy: false,
  start: () => set({ status: 'loading' }),
  receive: (cart) => set({ status: 'ready', cart, busy: false }),
  fail: () => set((s) => ({ status: s.cart ? 'ready' : 'error', busy: false })),
  setBusy: (busy) => set({ busy }),
  reset: () => set({ status: 'idle', cart: null, busy: false }),
}));
