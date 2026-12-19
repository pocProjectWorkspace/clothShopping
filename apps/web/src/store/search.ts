'use client';

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { storage } from './storage';

const MAX_RECENT = 8;

interface SearchState {
  recent: string[];
  remember: (query: string) => void;
  clear: () => void;
}

export const useSearchStore = create<SearchState>()(
  persist(
    (set) => ({
      recent: [],
      remember: (query) =>
        set((s) => {
          const q = query.trim();
          if (!q) return s;
          return { recent: [q, ...s.recent.filter((r) => r !== q)].slice(0, MAX_RECENT) };
        }),
      clear: () => set({ recent: [] }),
    }),
    { name: 'kapda-search', storage: createJSONStorage(storage) },
  ),
);
