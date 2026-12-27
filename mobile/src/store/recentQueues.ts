import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { useAuthStore } from '../data/auth';
import type { Track } from '../data/types';
import type { PlayingFrom } from '../../../shared/player/queue';
import {
  addRecentQueue,
  continuesQueue,
  noRecentQueues,
  readRecentQueues,
  removeRecentQueue,
  toRecentQueue,
  type PlayedQueue,
  type RecentQueues,
} from '../../../shared/player/recentQueues';

/**
 * This phone's copy of the account's recent queues: in AsyncStorage with the account it belongs
 * to, and in the store for the screens. Signing out deletes it; the account keeps its own
 * (data/sync.ts). Guests have none.
 */

const STORAGE_KEY = 'sonare.recentQueues';

export const useRecentQueuesStore = create<RecentQueues>(() => noRecentQueues);

/** What the phone has stored, whoever it belongs to. */
let stored: unknown = null;
let owner: string | null = null;
let loaded: Promise<void> | null = null;
/** Writes are chained, so an older list can never land after a newer one. */
let saving: Promise<unknown> = Promise.resolve();

export const saveRecentQueues = (next: RecentQueues): void => {
  if (!owner) return;
  stored = { userId: owner, items: next.items, removed: next.removed };
  useRecentQueuesStore.setState({ items: next.items, removed: next.removed });
  const raw = JSON.stringify(stored);
  saving = saving.then(() => AsyncStorage.setItem(STORAGE_KEY, raw)).catch(() => {});
};

const followAccount = () => {
  const { status, user } = useAuthStore.getState();
  // Until the saved session is read, nobody has signed out.
  if (status === 'loading') return;
  const userId = user?.id ?? null;
  if (userId ? userId === owner : !owner && !stored) return;
  owner = userId;
  if (!userId) {
    stored = null;
    saving = saving.then(() => AsyncStorage.removeItem(STORAGE_KEY)).catch(() => {});
  }
  useRecentQueuesStore.setState(userId ? readRecentQueues(stored, userId) : noRecentQueues);
};

/** Reads the list and follows the account from then on. Safe to call often. */
export const loadRecentQueues = (): Promise<void> => {
  loaded ??= AsyncStorage.getItem(STORAGE_KEY)
    .then((raw) => {
      stored = raw ? JSON.parse(raw) : null;
    })
    .catch(() => {})
    .then(() => {
      useAuthStore.subscribe(followAccount);
      followAccount();
    });
  return loaded;
};

/** Sends changes to the account; data/sync.ts sets it. */
let send: () => void = () => {};
export const setQueueSender = (next: () => void): void => {
  send = next;
};

/**
 * Something else takes over the player: keep the queue it had. On the phone first, then in the
 * account. Nothing is kept for guests, or when no song of the queue counted as a play.
 */
export const keepQueue = (played: PlayedQueue<Track>, lastPlayedAt = Date.now()): void => {
  const userId = useAuthStore.getState().user?.id;
  const entry = userId ? toRecentQueue(played, lastPlayedAt) : null;
  if (!entry) return;
  const add = () => {
    if (owner !== userId) return;
    saveRecentQueues(addRecentQueue(useRecentQueuesStore.getState(), { ...entry, sync: 'waiting' }));
    send();
  };
  if (owner) add();
  else void loadRecentQueues().then(add);
};

/**
 * `list` starts playing in place of `played`: keeps the old queue, and returns the new one's entry
 * id. That's the old one's when it's the same list again, otherwise none until a song is heard.
 */
export const replaceQueue = (
  played: PlayedQueue<Track>,
  list: readonly Track[],
  from: PlayingFrom | null,
): string | null => {
  if (continuesQueue(played, list, from)) return played.recentId ?? null;
  keepQueue(played);
  return null;
};

export const forgetQueue = (id: string): void => {
  saveRecentQueues(removeRecentQueue(useRecentQueuesStore.getState(), id));
  send();
};
