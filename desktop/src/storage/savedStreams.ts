import { useSyncExternalStore } from 'react';
import { getCurrentUser, onAuthChange } from '../api/auth';
import { CAPS } from '../lib/caps';
import { streamCache, type CachedStreamEntry } from '../youtube/streamCache';
import type { Track } from '../types';

/**
 * A song streamed in the desktop window is downloaded whole into the stream cache
 * (youtube/streamCache.ts) and stays there until the cache needs the room, so Offline Mode can
 * play it too. The cache only knows video ids: this keeps each streamed song's details, newest
 * first, for the signed-in user (a guest's for guests), so Home can list them. Kept in
 * localStorage; a different user sees none of them.
 */

const KEY = 'sonare_saved_streams';
const LIMIT = 300;

interface Stored {
  userId: string | null;
  tracks: Track[];
}

const EMPTY: Track[] = [];

/** The video id a track's stream is cached under; local files have none. */
const videoIdOf = (trackId: string): string | null => {
  if (!trackId || trackId.startsWith('local:')) return null;
  return trackId.startsWith('yt:') ? trackId.slice(3) : trackId;
};

const read = (): Stored => {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Stored | null;
    if (parsed && Array.isArray(parsed.tracks)) return { userId: parsed.userId ?? null, tracks: parsed.tracks };
  } catch {
    // Nothing usable stored.
  }
  return { userId: null, tracks: [] };
};

let stored: Stored = read();
const listeners = new Set<() => void>();

/** The whole cached file for this track, when the window has one (any quality). */
export const savedStreamFor = (trackId: string): CachedStreamEntry | null => {
  if (!CAPS.offlineMode) return null;
  const videoId = videoIdOf(trackId);
  return videoId ? streamCache.savedFor(videoId) : null;
};

/** The remembered songs of whoever is signed in that still have a whole file in the cache. */
const view = (): Track[] => {
  if (!CAPS.offlineMode || stored.userId !== (getCurrentUser()?.id ?? null)) return EMPTY;
  const tracks = stored.tracks.filter((track) => !!savedStreamFor(track.id));
  return tracks.length > 0 ? tracks : EMPTY;
};

let snapshot: Track[] = EMPTY;

const emit = () => {
  const next = view();
  const same = next.length === snapshot.length && next.every((track, i) => track === snapshot[i]);
  if (same) return;
  snapshot = next;
  for (const listener of listeners) listener();
};

/** Note a streamed song; playing it again moves it to the front. */
export const rememberSavedStream = (track: Track): void => {
  if (!CAPS.offlineMode || track.source === 'local' || !videoIdOf(track.id)) return;
  const userId = getCurrentUser()?.id ?? null;
  const earlier = stored.userId === userId ? stored.tracks : [];
  // The details a list row needs: not this queue's playlist row, waveform or lyrics.
  const details: Track = { ...track };
  delete details.entryId;
  delete details.peaks;
  delete details.lyrics;
  stored = { userId, tracks: [details, ...earlier.filter((t) => t.id !== track.id)].slice(0, LIMIT) };
  try {
    localStorage.setItem(KEY, JSON.stringify(stored));
  } catch {
    // Applies for this session only.
  }
  emit();
};

/** Songs streamed here before that Offline Mode can still play, newest first. */
export const useSavedStreams = (): Track[] => {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    () => snapshot,
  );
};

if (CAPS.offlineMode) {
  streamCache.subscribe(emit);
  onAuthChange(emit);
  void streamCache.load();
}

/** Testing: read storage again and recompute the list. */
export const _reloadSavedStreams = (): void => {
  stored = read();
  snapshot = EMPTY;
  emit();
};
