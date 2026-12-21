'use client';

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { addItem, removeItem, removeItems, setQuantity } from './bag.logic';
import type { BagItem } from './bag.logic';
import { storage } from './storage';

interface BagState {
  /** Stable id of this device bag, minted with its first item; a merge quotes it so it counts once. */
  id: string | null;
  items: BagItem[];
  couponCode: string | null;
  add: (variantId: string) => void;
  setQuantity: (variantId: string, quantity: number) => void;
  remove: (variantId: string) => void;
  removeMany: (variantIds: readonly string[]) => void;
  applyCoupon: (code: string) => void;
  removeCoupon: () => void;
  clear: () => void;
}

export const useBagStore = create<BagState>()(
  persist(
    (set) => ({
      id: null,
      items: [],
      couponCode: null,
      add: (variantId) =>
        set((s) => ({ id: s.id ?? crypto.randomUUID(), items: addItem(s.items, variantId) })),
      setQuantity: (variantId, quantity) =>
        set((s) => ({ items: setQuantity(s.items, variantId, quantity) })),
      remove: (variantId) => set((s) => ({ items: removeItem(s.items, variantId) })),
      removeMany: (variantIds) => set((s) => ({ items: removeItems(s.items, variantIds) })),
      applyCoupon: (code) => set({ couponCode: code.trim().toUpperCase() }),
      removeCoupon: () => set({ couponCode: null }),
      clear: () => set({ id: null, items: [], couponCode: null }),
    }),
    { name: 'kapda-bag', storage: createJSONStorage(storage) },
  ),
);

export function bagCount(items: readonly BagItem[]): number {
  return items.reduce((sum, i) => sum + i.quantity, 0);
}
