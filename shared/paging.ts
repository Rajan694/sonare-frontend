import { ApiError } from './api/client';

/**
 * The non-React paging/async pieces both apps' hooks repeat (desktop `api/hooks.ts`,
 * mobile `hooks/usePagedList.ts` + `data/hooks.ts`): turning an unknown failure into an
 * Error, appending a page without duplicating ids, deciding whether a failed refresh may
 * keep showing cached data, and the bounded in-memory caches behind "show it at once,
 * refresh quietly". The hooks themselves stay in each app (focus refetch, generation
 * guards and error text differ); only this logic is shared.
 */

/** Anything thrown becomes an `Error` (both apps already did exactly this). */
export const asError = (err: unknown): Error => (err instanceof Error ? err : new Error(String(err)));

/** Appends a page, leaving out anything whose id is already listed (a page can overlap the last one). */
export const appendPageItems = <T extends { id: string }>(items: T[], page: T[]): T[] => {
  const seen = new Set(items.map((item) => item.id));
  const next = [...items];
  for (const item of page) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    next.push(item);
  }
  return next;
};

/**
 * A refresh of cached data failed for a reason that says nothing about the data (offline, the
 * server or YouTube down): keep showing it. A clear answer about it (not found, not allowed) is
 * shown instead.
 */
export const keepsCached = (err: unknown): boolean =>
  !(err instanceof ApiError && err.status >= 400 && err.status < 500);

/** A bounded key→value cache that drops its oldest entry past `max` entries. */
export interface BoundedCache<V> {
  get: (key: string) => V | undefined;
  has: (key: string) => boolean;
  set: (key: string, value: V) => void;
  delete: (key: string) => void;
  clear: () => void;
  /** Keys currently held, oldest first (for prefix invalidation). */
  keys: () => string[];
  readonly size: number;
}

export const createBoundedCache = <V>(max: number): BoundedCache<V> => {
  const map = new Map<string, V>();
  const remember = (key: string, value: V): void => {
    map.delete(key);
    map.set(key, value);
    if (map.size > max) map.delete(map.keys().next().value!);
  };
  return {
    get: (key) => map.get(key),
    has: (key) => map.has(key),
    set: remember,
    delete: (key) => {
      map.delete(key);
    },
    clear: () => map.clear(),
    keys: () => [...map.keys()],
    get size() {
      return map.size;
    },
  };
};
