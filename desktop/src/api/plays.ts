import { getCurrentUser, isAuthenticated } from './auth';
import { requestSync } from './sync';
import { trackMeta } from '../../../shared/catalog/meta';
import type { Track, TrackMeta } from '../types';
import { rememberRecentPlay } from '../storage/recentPlays';

/**
 * Split a namespaced id (contract 8.1) into the TrackRef shape from 8.3. The backend
 * stores the bare id without its `yt:` / `local:` prefix, so strip it here.
 */
const trackRef = (trackId: string): { kind: 'server'; id: string } | { kind: 'local'; fingerprint: string } => {
  if (trackId.startsWith('local:')) return { kind: 'local', fingerprint: trackId.slice('local:'.length) };
  if (trackId.startsWith('yt:')) return { kind: 'server', id: trackId.slice('yt:'.length) };
  return { kind: 'server', id: trackId };
};

/**
 * Play counting.
 *
 * A play is recorded once the listener has actually heard the track — 30 seconds, or
 * half of it for anything shorter. The backend's POST /me/sync comments note that it
 * trusts the client to apply this threshold, so requesting a stream url deliberately
 * does not count: skipping through a queue would otherwise inflate every count.
 */

const PLAY_THRESHOLD_MS = 30_000;

/** Tracks already counted for the current playback session, keyed by track id + start time. */
const counted = new Set<string>();

const key = (trackId: string, startedAt: number): string => {
  return `${trackId}@${startedAt}`;
};

export const resetPlay = (trackId: string, startedAt: number): void => {
  counted.delete(key(trackId, startedAt));
};

/**
 * Every counted play lands in this on-device queue first, online or not; api/sync.ts
 * uploads it in the background and removes exactly what the server confirmed. Each play
 * carries the account it was heard on, so one made before a sign-out never lands on the
 * next account.
 */
export type PendingPlay = {
  trackRef: ReturnType<typeof trackRef>;
  at: number;
  ms: number;
  userId?: string;
  /** What the app knew about the song: the backend may never have seen one found in-app. */
  meta?: TrackMeta;
};
const PENDING_KEY = 'sonare_pending_plays';

const readPending = (): PendingPlay[] => {
  try {
    return JSON.parse(localStorage.getItem(PENDING_KEY) ?? '[]') as PendingPlay[];
  } catch {
    return [];
  }
};

const writePending = (plays: PendingPlay[]) => {
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify(plays));
  } catch {
    // Storage unavailable: offline plays are lost rather than blocking playback.
  }
};

const playKey = (p: PendingPlay): string => {
  const ref = p.trackRef.kind === 'local' ? p.trackRef.fingerprint : p.trackRef.id;
  return `${p.userId ?? ''}|${p.trackRef.kind}|${ref}|${p.at}`;
};

/** Plays waiting to upload for this account (queues from before the userId tag count too). */
export const pendingPlaysFor = (userId: string): PendingPlay[] => {
  return readPending().filter((p) => !p.userId || p.userId === userId);
};

/** Drop plays the server has stored. Anything queued while the upload ran stays. */
export const removePendingPlays = (done: PendingPlay[]): void => {
  if (!done.length) return;
  const gone = new Set(done.map(playKey));
  writePending(readPending().filter((p) => !gone.has(playKey(p))));
};

/** Drop pending plays waiting to sync for this user (e.g. after clearing history). */
export const dropPendingPlays = (userId?: string): void => {
  const current = readPending();
  if (!userId) {
    writePending([]);
  } else {
    writePending(current.filter((p) => p.userId && p.userId !== userId));
  }
};

/**
 * Call on each position update. Records the play the first time the threshold is met
 * for this listen, and only then returns true (for guests too); repeated calls are no-ops.
 */
export const maybeRecordPlay = (track: Track, startedAt: number, positionMs: number, durationMs: number): boolean => {
  const trackId = track.id;
  if (!trackId || positionMs <= 0) return false;

  const threshold = durationMs > 0 ? Math.min(PLAY_THRESHOLD_MS, durationMs / 2) : PLAY_THRESHOLD_MS;
  if (positionMs < threshold) return false;

  const k = key(trackId, startedAt);
  if (counted.has(k)) return false;
  counted.add(k);

  // This device's own list (Offline Mode's "Jump back in"), for guests too.
  rememberRecentPlay(track);
  // History belongs to an account; guests just listen.
  if (!isAuthenticated()) return true;

  const play: PendingPlay = {
    trackRef: trackRef(trackId),
    at: startedAt,
    ms: Math.round(positionMs),
    userId: getCurrentUser()?.id,
    meta: trackMeta(track),
  };
  writePending([...readPending(), play]);
  // Uploads straight away when online; in Offline Mode it waits for the switch back.
  requestSync();
  return true;
};
