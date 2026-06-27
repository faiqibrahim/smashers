import type { StorageLike } from "./types";

/**
 * An in-memory `StorageLike`. Used as the SSR fallback (no `window`) and as a
 * test double. Not persistent — fine for both purposes.
 */
export function createMemoryStorage(
  initial: Record<string, string> = {},
): StorageLike {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => void map.set(k, String(v)),
    removeItem: (k) => void map.delete(k),
  };
}

/** The browser's `localStorage` if available, else an in-memory fallback. */
export function defaultStorage(): StorageLike {
  if (typeof window !== "undefined" && window.localStorage) {
    return window.localStorage;
  }
  return createMemoryStorage();
}
