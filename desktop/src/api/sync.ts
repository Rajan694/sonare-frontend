import { useSyncExternalStore } from 'react';
import { api } from './api';
import { createPlaySync } from '../../../shared/sync/playSync';
import { createRecentQueuesSync } from '../../../shared/sync/recentQueuesSync';
import { getCurrentUser, onAuthChange } from './auth';
import { notifyPlaylistsChanged } from './hooks';
import { pendingPlaysFor, removePendingPlays, type PendingPlay } from './plays';
import { getRecentQueues, saveRecentQueues, startRecentQueues } from '../storage/recentQueues';

/**
 * Background sync. There is no "Sync now": plays queue on the device (plays.ts) and go up
 * on their own whenever the app is in Online Mode, signed in and has a network - at launch,
 * when the browser reports the connection is back, on switching to Online and after sign-in.
 *
 * A failed upload keeps its plays and retries with backoff (the server may be down while
 * the network is fine, which fires no `online` event); see shared/sync/playSync.ts.
 */

export interface SyncStatus {
  /** Plays on this device still waiting to upload for the signed-in account. */
  pending: number;
  syncing: boolean;
}

/** App is in Online Mode (App.tsx). Offline Mode never touches the network. */
let onlineMode = false;
/** Refresh server-backed lists once the next sync lands (after being offline). */
let refreshAfter = false;
let status: SyncStatus = { pending: 0, syncing: false };
const listeners = new Set<() => void>();

const setStatus = (patch: Partial<SyncStatus>) => {
  const user = getCurrentUser();
  const next = { ...status, pending: user ? pendingPlaysFor(user.id).length : 0, ...patch };
  if (next.pending === status.pending && next.syncing === status.syncing) return;
  status = next;
  listeners.forEach((fn) => fn());
};

const networkDown = (): boolean => {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
};

const canSync = () => onlineMode && !!getCurrentUser() && !networkDown();

// Batches, retries and backoff are shared with the Android app (shared/sync/playSync.ts).
const sync = createPlaySync<PendingPlay>({
  canSync,
  networkDown,
  pending: () => pendingPlaysFor(getCurrentUser()!.id),
  upload: (plays) => api.sync({ since: 0, plays, favourites: [], playlists: [] }).then(() => undefined),
  // An arrow: plays.ts imports this module too, so its exports may not be ready when this runs.
  remove: (plays) => removePendingPlays(plays),
  setSyncing: (syncing) => setStatus({ syncing }),
  extra: {
    wanted: () => refreshAfter,
    done: () => {
      if (!refreshAfter) return;
      refreshAfter = false;
      notifyPlaylistsChanged();
    },
  },
});

// Recent queues saved or removed here go up, and the account's list comes back.
const queueSync = createRecentQueuesSync({
  canSync,
  networkDown,
  userId: () => getCurrentUser()?.id ?? null,
  get: getRecentQueues,
  set: saveRecentQueues,
  api: {
    list: () => api.getRecentQueues(),
    save: (id, queue) => api.saveRecentQueue(id, queue),
    remove: (id) => api.deleteRecentQueue(id),
  },
});

export const requestQueueSync = (): void => queueSync.requestSync();

/** Also asks for the account's list: what other devices played, and the names the AI found. */
export const refreshRecentQueues = (): void => queueSync.refresh();

/** Upload whatever is waiting, if we can. Safe to call often: runs are serialised. */
export const requestSync = (): void => sync.requestSync();

const cancelRetries = () => {
  sync.cancelRetry();
  queueSync.cancelRetry();
};

/** Back online: everything held, now. */
const syncAll = () => {
  refreshAfter = true;
  sync.resetBackoff();
  requestSync();
  queueSync.resetBackoff();
  refreshRecentQueues();
};

/** App.tsx reports the effective mode; switching to Online pushes what Offline held. */
export const setSyncOnline = (online: boolean): void => {
  if (online === onlineMode) return;
  onlineMode = online;
  if (!online) return cancelRetries();
  syncAll();
};

let started = false;
/** Wire the triggers once, at launch. */
export const startBackgroundSync = (): void => {
  if (started) return;
  started = true;
  startRecentQueues();
  window.addEventListener('online', syncAll);
  window.addEventListener('offline', cancelRetries);
  let userId = getCurrentUser()?.id;
  onAuthChange((user) => {
    // Also called when the same account's details change.
    if (user && user.id !== userId) refreshRecentQueues();
    userId = user?.id;
    if (user) requestSync();
    else setStatus({});
  });
  requestSync();
  refreshRecentQueues();
};

export const updateSyncStatus = (): void => {
  setStatus({});
};

export const useSyncStatus = (): SyncStatus => {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => status,
  );
};
