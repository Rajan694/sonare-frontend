import { useState, useEffect, useCallback, useRef } from 'react';
import { ApiError } from '../../../shared/api/client';
import { api } from './api';
import { onFavouritesSaved } from './favourites';
import { fetchLyrics } from './lyricsAvailability';
import { getCurrentUser, isAuthReady, onAuthChange, onAuthReady } from './auth';
import { saveOfflinePlaylists } from '../storage/offlinePlaylists';
import type { Page, Track, User } from '../types';
import { useDevicePrefs } from '../storage/devicePrefs';
import { errorText } from '../i18n';

export interface AsyncState<T> {
  data: T | null;
  loading: boolean;
  error: Error | null;
  refetch: () => void;
}

export interface PagedList<T> {
  items: T[];
  loading: boolean;
  error: Error | null;
  /** Whether the server said there is another page to ask for. */
  hasMore: boolean;
  loadingMore: boolean;
  /** Why the last "Load more" failed; null when the last one worked. */
  moreError: string | null;
  loadMore: () => void;
  refetch: () => void;
  nextCursor?: string | null;
}

/**
 * The last result of each cached loader (useAsync's `cacheKey`), so a screen opened again shows
 * what it had at once and refreshes it quietly instead of showing a spinner.
 */
const cache = new Map<string, unknown>();
const MAX_CACHED = 80;

const remember = (key: string, value: unknown) => {
  cache.delete(key);
  cache.set(key, value);
  if (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value!);
};

export const clearLoaderCache = (): void => cache.clear();

/**
 * A refresh of cached data failed for a reason that says nothing about the data (offline, the
 * server or YouTube down): keep showing it. A clear answer about it (not found, not allowed) is
 * shown instead.
 */
const keepsCached = (err: unknown): boolean => !(err instanceof ApiError && err.status >= 400 && err.status < 500);

/**
 * What a cached paged list keeps: every page fetched so far, so returning to a list shows the
 * pages it already had (and where Load more resumes) while a fresh first page loads.
 */
interface PagedCacheEntry<T> {
  items: T[];
  nextCursor: string | null;
}

const pagedCache = new Map<string, PagedCacheEntry<never>>();
const MAX_PAGED_CACHED = 40;

const rememberPaged = <T>(key: string, entry: PagedCacheEntry<T>): void => {
  pagedCache.delete(key);
  pagedCache.set(key, entry as PagedCacheEntry<never>);
  if (pagedCache.size > MAX_PAGED_CACHED) pagedCache.delete(pagedCache.keys().next().value!);
};

/** Drop one cached paged list (`cacheKey:id`) or, without an id, every list under `cacheKey`. */
export const invalidatePagedCache = (cacheKey: string, id?: string): void => {
  if (id !== undefined) {
    pagedCache.delete(`${cacheKey}:${id}`);
    return;
  }
  for (const key of [...pagedCache.keys()]) if (key.startsWith(`${cacheKey}:`)) pagedCache.delete(key);
};

/**
 * A list that comes in pages: the first page loads on its own (again when `deps` change or
 * `refetch` is called), and `loadMore` appends the next one, dropping anything already shown.
 * With a `cacheKey`, returning to the same list shows the cached pages at once (no loading state)
 * while the first page refreshes; the item type's first dep is the list id (album/artist/playlist)
 * — or the whole key when the id is in `deps`. Keyed like `useAsync`'s cache, in memory only.
 */
export const usePagedList = <T extends { id: string }>(
  fetchPage: (cursor?: string) => Promise<Page<T>>,
  deps: unknown[] = [],
  options: { enabled?: boolean; cacheKey?: string } = {},
): PagedList<T> => {
  const { enabled = true, cacheKey } = options;
  // The list identity: cacheKey + the id in deps[0] (album/artist/playlist id, or a whole-list key).
  const id = deps[0];
  const key = cacheKey
    ? `${cacheKey}:${typeof id === 'string' || typeof id === 'number' ? id : JSON.stringify(id)}`
    : null;
  const [items, setItems] = useState<T[]>(() =>
    enabled && key && pagedCache.has(key) ? pagedCache.get(key)!.items : [],
  );
  const [loading, setLoading] = useState<boolean>(enabled && !(key && pagedCache.has(key)));
  const [error, setError] = useState<Error | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const [trigger, setTrigger] = useState(0);
  // Bumped for every first page, so a "Load more" answer for the old list is dropped.
  const generation = useRef(0);

  const refetch = useCallback(() => setTrigger((t) => t + 1), []);
  // Same trick as useAsync: a fixed-size dependency array for a caller-chosen list of deps.
  const depKey = JSON.stringify(deps);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }

    let isMounted = true;
    generation.current += 1;
    const cached = key && pagedCache.has(key) ? pagedCache.get(key)! : null;
    // A cached list is already on screen: keep it up while the first page refreshes.
    const quiet = !!cached;
    setLoading(!quiet);
    setError(null);
    setMoreError(null);
    setNextCursor(cached ? cached.nextCursor : null);
    setLoadingMore(false);

    fetchPage()
      .then((page) => {
        const next = page.meta?.nextCursor ?? null;
        if (key) rememberPaged(key, { items: page.items, nextCursor: next });
        if (!isMounted) return;
        setItems(page.items);
        setNextCursor(next);
        setLoading(false);
      })
      .catch((err) => {
        if (!isMounted) return;
        // Same rule as useAsync: a refresh that failed for a reason about the network keeps the
        // cached pages on screen instead of blanking the list with an error.
        if (!quiet || !keepsCached(err)) {
          setError(err instanceof Error ? err : new Error(String(err)));
          if (!quiet) setItems([]);
          setNextCursor(cached ? cached.nextCursor : null);
        }
        setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [enabled, trigger, depKey, key]);

  const loadMore = useCallback(() => {
    if (!nextCursor || loadingMore) return;
    const asked = generation.current;
    setLoadingMore(true);
    setMoreError(null);
    fetchPage(nextCursor)
      .then((page) => {
        if (asked !== generation.current) return;
        setItems((prev) => {
          const seen = new Set(prev.map((item) => item.id));
          const merged = [...prev, ...page.items.filter((item) => !seen.has(item.id))];
          const next = page.meta?.nextCursor ?? null;
          if (key) rememberPaged(key, { items: merged, nextCursor: next });
          return merged;
        });
        setNextCursor(page.meta?.nextCursor ?? null);
      })
      .catch((err) => {
        if (asked === generation.current) setMoreError(errorText(err));
      })
      .finally(() => {
        if (asked === generation.current) setLoadingMore(false);
      });
  }, [nextCursor, loadingMore, depKey, key]);

  return {
    items,
    loading,
    error,
    hasMore: nextCursor !== null,
    loadingMore,
    moreError,
    loadMore,
    refetch,
    nextCursor,
  };
};

export const useAuth = (): { user: User | null; ready: boolean } => {
  const [user, setUser] = useState<User | null>(getCurrentUser());
  const [ready, setReady] = useState<boolean>(isAuthReady());

  useEffect(() => {
    const unsubAuth = onAuthChange((u) => setUser(u));
    const unsubReady = onAuthReady(() => setReady(true));
    return () => {
      unsubAuth();
      unsubReady();
    };
  }, []);

  return { user, ready };
};

/**
 * With a `cacheKey`, the last result for the same deps shows straight away (no spinner) while a
 * fresh one loads; if that refresh fails, what is shown stays and no error appears.
 */
export const useAsync = <T>(
  asyncFn: () => Promise<T>,
  deps: any[] = [],
  options: { enabled?: boolean; initialData?: T | null; cacheKey?: string } = {},
): AsyncState<T> => {
  const { enabled = true, initialData = null, cacheKey } = options;
  const key = cacheKey ? `${cacheKey}:${JSON.stringify(deps)}` : null;
  const [data, setData] = useState<T | null>(() =>
    enabled && key && cache.has(key) ? (cache.get(key) as T) : initialData,
  );
  const [loading, setLoading] = useState<boolean>(enabled && !(key && cache.has(key)));
  const [error, setError] = useState<Error | null>(null);
  const [trigger, setTrigger] = useState(0);

  const refetch = useCallback(() => {
    setTrigger((t) => t + 1);
  }, []);

  // Serialize the caller's deps into one string so the effect's dependency array is a
  // fixed size regardless of how many deps a call site passes. Computed inline rather
  // than via useMemo: `deps` is a fresh array literal on every render, so memoising on
  // [deps] would recompute every render anyway while costing an extra hook slot.
  const depKey = JSON.stringify(deps);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      // e.g. signed out: don't keep showing the previous user's data.
      setData(initialData);
      return;
    }

    let isMounted = true;
    const quiet = !!key && cache.has(key);
    if (quiet) setData(cache.get(key!) as T);
    setLoading(!quiet);
    setError(null);

    asyncFn()
      .then((res) => {
        if (key) remember(key, res);
        if (isMounted) {
          setData(res);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (quiet && !keepsCached(err)) cache.delete(key!);
        if (isMounted) {
          if (!quiet || !keepsCached(err)) {
            setData(initialData);
            setError(err);
          }
          setLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [enabled, trigger, depKey, key]);

  return { data, loading, error, refetch };
};

export const useAuthAsync = <T>(
  asyncFn: () => Promise<T>,
  deps: any[] = [],
  options: { enabled?: boolean; initialData?: T | null; accountOnly?: boolean; cacheKey?: string } = {},
): AsyncState<T> => {
  const { user, ready } = useAuth();
  const { enabled = true, initialData = null, accountOnly = false, cacheKey } = options;

  // Wait for auth to settle during cold boot before firing /me calls, and refetch on user state change.
  // Account-only data isn't asked for at all while listening as a guest.
  const shouldRun = enabled && ready && (!accountOnly || !!user);

  return useAsync(asyncFn, [user?.id, ready, ...deps], { enabled: shouldRun, initialData, cacheKey });
};

/** `value` once it has stopped changing for `delayMs`; `initial` until then (default: `value` itself). */
export const useDebounce = <T>(value: T, delayMs: number = 300, initial: T = value): T => {
  const [debounced, setDebounced] = useState(initial);
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebounced(value);
    }, delayMs);
    return () => {
      clearTimeout(handler);
    };
  }, [value, delayMs]);
  return debounced;
};

// Catalog hooks (unauthenticated, immediate)
export const useTrending = (region: string = 'IN', limit: number = 50) => {
  return useAsync(() => api.getTrending(region, limit), [region, limit], { cacheKey: 'trending' });
};

/** One search; `query` should already be settled (the Search screen debounces what is typed). */
export const useSearch = (
  query: string,
  type: 'songs' | 'albums' | 'artists' | 'playlists' | 'all' = 'all',
  cursor?: string,
  enabled: boolean = true,
) => {
  const q = query.trim();
  return useAsync(() => api.search(q, type, cursor), [q, type, cursor], {
    enabled: enabled && q.length > 0,
  });
};

/**
 * Autocomplete for the search field, asked for once typing pauses. The previous list stays up
 * while the next one loads, so it doesn't flicker on every keystroke.
 */
export const useSearchSuggestions = (query: string, enabled: boolean = true): string[] => {
  const debouncedQuery = useDebounce(query.trim(), 250);
  const on = enabled && debouncedQuery.length > 0 && debouncedQuery.length <= 200;
  const { data } = useAsync(() => api.searchSuggestions(debouncedQuery), [debouncedQuery], { enabled: on });
  return on && query.trim() ? (data ?? []).slice(0, 8) : [];
};

export const useGenres = () => {
  return useAsync(() => api.getGenres(), [], { cacheKey: 'genres' });
};

export const useAlbum = (id: string | undefined) => {
  return useAsync(() => (id ? api.getAlbum(id) : Promise.reject(new Error('Missing album id'))), [id], {
    enabled: !!id,
    cacheKey: 'album',
  });
};

export const useAlbumTracks = (id: string | undefined, cursor?: string) => {
  return useAsync(
    () => (id ? api.getAlbumTracks(id, cursor) : Promise.reject(new Error('Missing album id'))),
    [id, cursor],
    { enabled: !!id, cacheKey: 'albumTracks' },
  );
};

export const useArtist = (id: string | undefined) => {
  return useAsync(() => (id ? api.getArtist(id) : Promise.reject(new Error('Missing artist id'))), [id], {
    enabled: !!id,
    cacheKey: 'artist',
  });
};

export const useArtistTopTracks = (id: string | undefined, limit: number = 20) => {
  return useAsync(
    () => (id ? api.getArtistTopTracks(id, limit) : Promise.reject(new Error('Missing artist id'))),
    [id, limit],
    { enabled: !!id, cacheKey: 'artistTop' },
  );
};

export const useArtistAlbums = (id: string | undefined, cursor?: string) => {
  return useAsync(
    () => (id ? api.getArtistAlbums(id, cursor) : Promise.reject(new Error('Missing artist id'))),
    [id, cursor],
    { enabled: !!id, cacheKey: 'artistAlbums' },
  );
};

/** The user's own playlists (contract §8.1 `sonare:` ids) live under /me, not the public catalog. */
const isOwnPlaylist = (id: string) => id.startsWith('sonare:');

export const usePlaylist = (id: string | undefined) => {
  const result = useAuthAsync(
    () =>
      !id
        ? Promise.reject(new Error('Missing playlist id'))
        : isOwnPlaylist(id)
          ? api.getMyPlaylist(id)
          : api.getPlaylist(id),
    [id],
    { enabled: !!id, accountOnly: !!id && isOwnPlaylist(id), cacheKey: 'playlist' },
  );
  // Renamed (or changed) elsewhere, e.g. from the sidebar's menu: show the new name.
  const { refetch } = result;
  const own = !!id && isOwnPlaylist(id);
  useEffect(() => {
    if (!own) return;
    window.addEventListener(PLAYLISTS_CHANGED, refetch);
    return () => window.removeEventListener(PLAYLISTS_CHANGED, refetch);
  }, [refetch, own]);
  return result;
};

export const usePlaylistTracks = (id: string | undefined, cursor?: string, enabled: boolean = true) => {
  const result = useAuthAsync(
    () =>
      !id
        ? Promise.reject(new Error('Missing playlist id'))
        : isOwnPlaylist(id)
          ? api.getMyPlaylistTracks(id)
          : api.getPlaylistTracks(id, cursor),
    [id, cursor],
    { enabled: enabled && !!id, accountOnly: !!id && isOwnPlaylist(id), cacheKey: 'playlistTracks' },
  );
  const { refetch } = result;
  const own = !!id && isOwnPlaylist(id);
  useEffect(() => {
    if (!own) return;
    window.addEventListener(PLAYLISTS_CHANGED, refetch);
    return () => window.removeEventListener(PLAYLISTS_CHANGED, refetch);
  }, [refetch, own]);
  return result;
};

// User /me hooks (wait for auth settlement and react to login)
export const useLibraryTracks = (params?: {
  filter?: 'all' | 'liked';
  sort?: 'addedAt' | 'title' | 'artist' | 'album' | 'durationMs' | 'playCount';
  order?: 'asc' | 'desc';
  limit?: number;
  cursor?: string;
}) => {
  return useAuthAsync(
    () => api.getLibraryTracks(params),
    [params?.filter, params?.sort, params?.order, params?.limit, params?.cursor],
    { accountOnly: true },
  );
};

export interface LibrarySongs {
  items: Track[];
  loading: boolean;
  error: Error | null;
  hasMore: boolean;
  loadingMore: boolean;
  moreError: string | null;
  loadMore: () => void;
  refetch: () => void;
  nextCursor?: string | null;
  /** meta.total from the first page, or null until it arrives. */
  total: number | null;
  /** Fetch every remaining page and return the full list (for Play all / Shuffle / filters). */
  loadAll: () => Promise<Track[]>;
}

type SortKey = 'addedAt' | 'title' | 'artist' | 'album' | 'durationMs' | 'playCount';

/**
 * Paged library songs from the server. Enabled only when signed in and online.
 */
export const useLibrarySongs = ({
  filter,
  sort,
  enabled: enabledProp = true,
}: {
  filter: 'all' | 'liked';
  sort: { key: SortKey; desc: boolean } | null;
  enabled?: boolean;
}): LibrarySongs => {
  const { user, ready } = useAuth();
  const [total, setTotal] = useState<number | null>(null);
  const [loadedAll, setLoadedAll] = useState<Track[] | null>(null);
  const generation = useRef(0);

  // Include user id, readiness, and online state in enabled.
  const enabled = enabledProp && ready && !!user;

  const sortKey = sort?.key ?? 'addedAt';
  // Only send order when it differs from the natural default for the field.
  const naturalDesc = sortKey === 'addedAt' || sortKey === 'playCount';
  const isReversed = sort ? sort.desc !== naturalDesc : false;
  const effectiveOrder: 'asc' | 'desc' | undefined = isReversed ? (naturalDesc ? 'asc' : 'desc') : undefined;

  // Reset loadedAll and total, and bump generation when query params, auth, or enabled changes
  useEffect(() => {
    generation.current += 1;
    setLoadedAll(null);
    setTotal(null);
  }, [filter, sortKey, effectiveOrder, user?.id, ready, enabled]);

  // A heart saved anywhere changes the library lists (liking adds, unliking removes from Liked):
  // drop the cached pages so the next open re-fetches instead of resurrecting the old list.
  useEffect(() => onFavouritesSaved(() => invalidatePagedCache('librarySongs')), []);

  const fetchPage = useCallback(
    (cursor?: string) =>
      api.getLibraryTracks({ filter, sort: sortKey, order: effectiveOrder, limit: 100, cursor }).then((page) => {
        if (!cursor && page.meta?.total !== undefined) setTotal(page.meta.total);
        return page;
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filter, sortKey, effectiveOrder, user?.id, ready],
  );

  const list = usePagedList(fetchPage, [filter, sortKey, effectiveOrder, user?.id, ready], {
    enabled,
    // deps[0] is the filter, so the key is librarySongs:<filter> — a different sort refreshes it.
    cacheKey: 'librarySongs',
  });

  const loadAll = useCallback(async (): Promise<Track[]> => {
    if (loadedAll) return loadedAll;
    if (!list.loading && !list.hasMore) {
      setLoadedAll(list.items);
      return list.items;
    }
    const gen = generation.current;
    let all: Track[] = [...list.items];
    let cursor = list.nextCursor;

    if (all.length === 0 && !cursor) {
      const first = await api.getLibraryTracks({ filter, sort: sortKey, order: effectiveOrder, limit: 100 });
      if (gen !== generation.current) return [];
      all = first.items;
      cursor = first.meta?.nextCursor;
    }

    while (cursor) {
      const page = await api.getLibraryTracks({ filter, sort: sortKey, order: effectiveOrder, limit: 100, cursor });
      if (gen !== generation.current) return [];
      all = [...all, ...page.items];
      cursor = page.meta?.nextCursor;
    }

    if (gen === generation.current) {
      setLoadedAll(all);
    }
    return all;
  }, [loadedAll, list.loading, list.hasMore, list.items, list.nextCursor, filter, sortKey, effectiveOrder]);

  return {
    ...list,
    // Until sign-in settles (a slow /auth/me) nothing has been asked for yet, which is
    // still loading, not an empty library.
    loading: list.loading || (enabledProp && !ready),
    items: loadedAll ?? list.items,
    hasMore: loadedAll ? false : list.hasMore,
    nextCursor: loadedAll ? null : list.nextCursor,
    total,
    loadAll,
  };
};

export const useLibraryAlbums = (cursor?: string) => {
  const result = useAuthAsync(() => api.getLibraryAlbums(cursor), [cursor], {
    accountOnly: true,
    cacheKey: 'libraryAlbums',
  });
  const { refetch } = result;
  useEffect(() => {
    window.addEventListener(PLAYLISTS_CHANGED, refetch);
    return () => window.removeEventListener(PLAYLISTS_CHANGED, refetch);
  }, [refetch]);
  return result;
};

export const useLibraryArtists = (cursor?: string) => {
  return useAuthAsync(() => api.getLibraryArtists(cursor), [cursor], { accountOnly: true, cacheKey: 'libraryArtists' });
};

export const useFavourites = (cursor?: string) => {
  const result = useAuthAsync(() => api.getFavouriteTracks(cursor), [cursor], {
    accountOnly: true,
    cacheKey: 'favourites',
  });
  const { refetch } = result;
  // A heart toggled anywhere (player, another list) changes this list.
  useEffect(() => onFavouritesSaved(refetch), [refetch]);
  return result;
};

const HISTORY_CLEARED = 'sonare:history-cleared';

/** Tell every mounted history list (Home, Library) to refetch after play history is cleared. */
export const notifyHistoryCleared = (): void => {
  window.dispatchEvent(new Event(HISTORY_CLEARED));
};

/** Lists built from play history reload when it is cleared. */
const useRefetchOnHistoryCleared = (refetch: () => void) => {
  useEffect(() => {
    window.addEventListener(HISTORY_CLEARED, refetch);
    return () => window.removeEventListener(HISTORY_CLEARED, refetch);
  }, [refetch]);
};

export const useRecentlyPlayed = (limit: number = 20) => {
  const result = useAuthAsync(() => api.getRecentlyPlayed(limit), [limit], {
    accountOnly: true,
    cacheKey: 'recentlyPlayed',
  });
  useRefetchOnHistoryCleared(result.refetch);
  return result;
};

export const useNotPlayedLately = (limit: number = 20, enabled: boolean = true) => {
  const result = useAuthAsync(() => api.getNotPlayedLately(limit), [limit], {
    accountOnly: true,
    enabled,
    cacheKey: 'notPlayedLately',
  });
  useRefetchOnHistoryCleared(result.refetch);
  return result;
};

export const useMostPlayed = (params?: { limit?: number; window?: '30d' }) => {
  const result = useAuthAsync(() => api.getMostPlayed(params), [params?.limit, params?.window], {
    accountOnly: true,
    cacheKey: 'mostPlayed',
  });
  useRefetchOnHistoryCleared(result.refetch);
  return result;
};

const PLAYLISTS_CHANGED = 'sonare:playlists-changed';

/** Tell every mounted playlist list (sidebar, pickers) to refetch. */
export const notifyPlaylistsChanged = (): void => {
  window.dispatchEvent(new Event(PLAYLISTS_CHANGED));
};

export const useMyPlaylists = (enabled: boolean = true) => {
  const result = useAuthAsync(() => api.getMyPlaylists(), [], { accountOnly: true, enabled, cacheKey: 'myPlaylists' });
  const { data, refetch } = result;
  // Keep the server's list for Offline Mode (storage/offlinePlaylists.ts).
  useEffect(() => {
    if (data) saveOfflinePlaylists(data.items);
  }, [data]);
  useEffect(() => {
    window.addEventListener(PLAYLISTS_CHANGED, refetch);
    return () => window.removeEventListener(PLAYLISTS_CHANGED, refetch);
  }, [refetch]);
  return result;
};

export const useSavedPlaylists = (enabled: boolean = true) => {
  const result = useAuthAsync(() => api.getSavedPlaylists(), [], { accountOnly: true, enabled });
  const { refetch } = result;
  useEffect(() => {
    window.addEventListener(PLAYLISTS_CHANGED, refetch);
    return () => window.removeEventListener(PLAYLISTS_CHANGED, refetch);
  }, [refetch]);
  return result;
};

export const useLyrics = (
  track: Pick<Track, 'id' | 'title' | 'artist' | 'durationMs'> | null | undefined,
  prefer: 'synced' | 'plain' = 'synced',
) => {
  const { lyricsScript } = useDevicePrefs();
  const trackId = track?.id;
  return useAsync(
    // The same request the Lyrics buttons made when the song started, if there was one.
    () => (track ? fetchLyrics(track, prefer, lyricsScript) : Promise.reject(new Error('Missing track id'))),
    [trackId, prefer, lyricsScript],
    // Local files are unknown to the server; their lyrics come from the file (tags or a .lrc).
    { enabled: !!trackId && !trackId.startsWith('local:') },
  );
};

export const usePeaks = (trackId: string | undefined, bars: number = 150) => {
  return useAsync(
    () => (trackId ? api.getTrackPeaks(trackId, bars) : Promise.reject(new Error('Missing track id'))),
    [trackId, bars],
    { enabled: !!trackId && !trackId.startsWith('local:') },
  );
};
