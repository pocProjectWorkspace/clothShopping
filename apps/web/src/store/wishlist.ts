'use client';

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { toggleWishlist } from './bag.logic';
import { storage } from './storage';

interface WishlistState {
  ids: string[];
  toggle: (productId: string) => void;
}

export const useWishlistStore = create<WishlistState>()(
  persist(
    (set) => ({
      ids: [],
      toggle: (productId) => set((s) => ({ ids: toggleWishlist(s.ids, productId) })),
    }),
    { name: 'kapda-wishlist', storage: createJSONStorage(storage) },
  ),
);
