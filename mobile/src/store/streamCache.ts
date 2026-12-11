import { useMemo } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { useAuthStore } from '../data/auth';
import type { Track } from '../data/types';
import { SonarePlayer } from '../native/SonarePlayer';
import { usePhoneTracks } from './localMusic';

/**
 * Streamed songs the phone's stream cache holds whole, so Offline Mode can play them too.
 *
 * The native cache (300 MB, the least recently played go first) only knows its keys, each
 * `<track id>:<format>` as AudioEngine's loads passed them. The song itself (title, artist,
 * artwork) is remembered here when its stream loads, and `complete` says which of those the
 * cache holds from the first byte to the last, read again with `refresh`. A song only partly
 * streamed (skipped half-way) isn't offered: it would stop where the saved part ends.
 *
 * The remembered songs belong to whoever was signed in (or the guest), like the offline
 * playlists: someone else signing in on the phone doesn't see them.
 */

const STORAGE_KEY = 'sonare.streamedTracks';
/** More than the cache holds at the usual few MB a song; the oldest are forgotten first. */
const MAX_TRACKS = 300;
/** The host of the url that loads a song from the stream cache alone (see `cachedStreamUrl`). */
const CACHE_HOST = 'stream-cache.sonare.invalid';

interface Saved {
  userId: string | null;
  /** Most recently streamed first. */
  tracks: Track[];
}

interface StreamCacheStore {
  /** The current user's streamed songs, most recent first (whole in the cache or not). */
  tracks: Track[];
  /** The cache key holding the whole song, by track id. */
  complete: Record<string, string>;
  hydrate: () => Promise<void>;
  /** A song's stream just loaded: keep its details for when it plays from the cache. */
  remember: (track: Track) => void;
  /** Reads again which songs the cache holds whole. */
  refresh: () => Promise<void>;
}

let saved: Saved = { userId: null, tracks: [] };
let watching = false;

const currentUserId = () => useAuthStore.getState().user?.id ?? null;

const persist = () => {
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(saved)).catch(() => {});
};

/** The track a cache key belongs to: everything before the last colon (`<id>:<format>`). */
export const trackIdOfKey = (key: string): string | null => {
  const at = key.lastIndexOf(':');
  return at > 0 ? key.slice(0, at) : null;
};

export const useStreamCacheStore = create<StreamCacheStore>((set) => {
  /** Shows the signed-in user's songs, and nothing for anyone else. */
  const apply = () => {
    set({ tracks: saved.userId === currentUserId() ? saved.tracks : [] });
  };

  const watch = () => {
    if (watching) return;
    watching = true;
    useAuthStore.subscribe((state, prev) => {
      if (state.user?.id !== prev.user?.id) apply();
    });
  };

  return {
    tracks: [],
    complete: {},

    hydrate: async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        const stored = raw ? JSON.parse(raw) : null;
        if (stored && Array.isArray(stored.tracks)) {
          saved = { userId: typeof stored.userId === 'string' ? stored.userId : null, tracks: stored.tracks };
        }
      } catch {
        // Nothing stored, or unreadable: start empty.
      }
      watch();
      apply();
      await useStreamCacheStore.getState().refresh();
    },

    remember: (track) => {
      if (track.source !== 'server') return;
      watch();
      const userId = currentUserId();
      const before = saved.userId === userId ? saved.tracks : [];
      // A playlist row's own id means nothing outside that playlist.
      const song: Track = { ...track, entryId: undefined };
      saved = { userId, tracks: [song, ...before.filter((t) => t.id !== track.id)].slice(0, MAX_TRACKS) };
      apply();
      persist();
    },

    refresh: async () => {
      let entries;
      try {
        entries = await SonarePlayer.streamCacheEntries();
      } catch {
        return; // the cache couldn't be read; what was known stays
      }
      const complete: Record<string, string> = {};
      for (const { key, complete: whole } of entries) {
        const id = whole ? trackIdOfKey(key) : null;
        if (id && !complete[id]) complete[id] = key;
      }
      const before = useStreamCacheStore.getState().complete;
      const same =
        Object.keys(before).length === Object.keys(complete).length &&
        Object.entries(complete).every(([id, key]) => before[id] === key);
      if (!same) set({ complete });
    },
  };
});

/** The cache key that holds `trackId` whole, if any. */
export const cachedStreamKey = (trackId: string): string | null =>
  useStreamCacheStore.getState().complete[trackId] ?? null;

/**
 * A url that plays the song saved under `key` with no network: the player reads the stream
 * cache by key, and a whole song never reaches the url. The host can't resolve (`.invalid`),
 * so a song evicted in the meantime fails at once instead of playing something else.
 */
export const cachedStreamUrl = (key: string): string => `https://${CACHE_HOST}/${encodeURIComponent(key)}`;

/** The cache key a `cachedStreamUrl` stands for; null for any other url. */
export const keyOfCachedStreamUrl = (url: string): string | null => {
  const prefix = `https://${CACHE_HOST}/`;
  return url.startsWith(prefix) ? decodeURIComponent(url.slice(prefix.length)) : null;
};

/** Streamed songs the cache holds whole and that aren't on the phone otherwise, most recent first. */
export const useCachedStreamTracks = (): Track[] => {
  const tracks = useStreamCacheStore((state) => state.tracks);
  const complete = useStreamCacheStore((state) => state.complete);
  const phoneTracks = usePhoneTracks();
  return useMemo(() => {
    const onPhone = new Set(phoneTracks.map((track) => track.id));
    return tracks.filter((track) => !!complete[track.id] && !onPhone.has(track.id));
  }, [tracks, complete, phoneTracks]);
};

/**
 * Every song that plays with no internet: the phone's own (downloads, music folders), then the
 * streamed songs the cache holds whole.
 */
export const useOfflineTracks = (): Track[] => {
  const phoneTracks = usePhoneTracks();
  const cached = useCachedStreamTracks();
  return useMemo(() => (cached.length ? [...phoneTracks, ...cached] : phoneTracks), [phoneTracks, cached]);
};
