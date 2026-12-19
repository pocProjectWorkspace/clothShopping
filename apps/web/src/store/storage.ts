import type { StateStorage } from 'zustand/middleware';

const memory = new Map<string, string>();

const memoryStorage: StateStorage = {
  getItem: (name) => memory.get(name) ?? null,
  setItem: (name, value) => void memory.set(name, value),
  removeItem: (name) => void memory.delete(name),
};

/** localStorage in the browser, an in-memory map on the server so persist never throws. */
export const storage = (): StateStorage =>
  typeof window === 'undefined' ? memoryStorage : window.localStorage;
