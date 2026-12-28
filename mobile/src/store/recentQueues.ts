import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { useAuthStore } from '../data/auth';
import type { Track } from '../data/types';
import type { PlayingFrom } from '../../../shared/player/queue';
import i18n, { queueName } from '../i18n';
import { showSnackbar } from './snackbar';
import {
  addRecentQueue,
  continuesQueue,
  noRecentQueues,
  putBackQueue,
  readRecentQueues,
  removeRecentQueue,
  toRecentQueue,
  unsentQueues,
  type DeviceQueue,
  type PlayedQueue,
  type RecentQueues,
} from '../../../shared/player/recentQueues';

/**
 * This phone's copy of the account's recent queues: in AsyncStorage with the account it belongs
 * to, and in the store for the screens. Signing out deletes it, except what the account hasn't been
 * told yet; the account keeps its own (data/sync.ts). Guests have none.
 */

const STORAGE_KEY = 'sonare.recentQueues';
/** The account hears of a removal once its Undo is gone (the snackbar shows for 5 seconds). */
const UNDO_MS = 6_000;

export const useRecentQueuesStore = create<RecentQueues>(() => noRecentQueues);

/** What the phone has stored, whoever it belongs to. */
let stored: ({ userId: string } & RecentQueues) | null = null;
/** The signed-in account; undefined until the saved session was read. */
let owner: string | null | undefined;
let loaded: Promise<void> | null = null;
/** Writes are chained, so an older list can never land after a newer one. */
let saving: Promise<unknown> = Promise.resolve();

const store = (next: typeof stored) => {
  stored = next;
  const raw = next && JSON.stringify(next);
  saving = saving
    .then(() => (raw ? AsyncStorage.setItem(STORAGE_KEY, raw) : AsyncStorage.removeItem(STORAGE_KEY)))
    .catch(() => {});
};

export const saveRecentQueues = (next: RecentQueues): void => {
  if (!owner) return;
  useRecentQueuesStore.setState({ items: next.items, removed: next.removed });
  store({ userId: owner, items: next.items, removed: next.removed });
};

/** The account was deleted: nothing of it stays on this phone. */
export const eraseRecentQueues = (): void => store(null);

const followAccount = () => {
  const { status, user } = useAuthStore.getState();
  // Until the saved session is read, nobody has signed out.
  if (status === 'loading') return;
  const userId = user?.id ?? null;
  if (userId === owner) return;
  owner = userId;
  if (!userId && stored) {
    // Signed out before everything was sent (offline, say): that waits for the next sign-in.
    const unsent = unsentQueues(readRecentQueues(stored, stored.userId));
    store(unsent.items.length || unsent.removed.length ? { userId: stored.userId, ...unsent } : null);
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

/** Removes a queue here and in the account, with Undo. */
export const forgetQueue = (entry: DeviceQueue): void => {
  saveRecentQueues(removeRecentQueue(useRecentQueuesStore.getState(), entry.id));
  setTimeout(() => send(), UNDO_MS);
  const from = owner;
  showSnackbar({
    title: i18n.t('player:queuePanel.removedTitle', { title: queueName(entry) }),
    icon: 'trash',
    action: {
      label: i18n.t('common:actions.undo'),
      onPress: () => {
        if (owner !== from) return;
        saveRecentQueues(putBackQueue(useRecentQueuesStore.getState(), entry));
        send();
      },
    },
  });
};
