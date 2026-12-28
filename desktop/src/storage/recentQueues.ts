import { getCurrentUser, onAuthChange } from '../api/auth';
import { store } from '../store';
import { setRecentQueues } from '../store/recentQueuesSlice';
import { noRecentQueues, readRecentQueues, unsentQueues, type RecentQueues } from '../../../shared/player/recentQueues';

/**
 * This device's copy of the account's recent queues: in localStorage with the account it belongs
 * to, and in the store for the screens. Signing out deletes it, except what the account hasn't been
 * told yet; the account keeps its own.
 */

const KEY = 'sonare_recent_queues';

let owner: string | null = null;

const read = (): RecentQueues => {
  try {
    return readRecentQueues(JSON.parse(localStorage.getItem(KEY) ?? 'null'), owner);
  } catch {
    return noRecentQueues;
  }
};

const write = (userId: string, queues: RecentQueues) => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ userId, ...queues }));
  } catch {
    // Storage full or blocked: the list lasts until the app closes, and the account has it.
  }
};

export const getRecentQueues = (): RecentQueues => store.getState().recentQueues;

/** Guests have no recent queues, so nothing is kept without an account. */
export const saveRecentQueues = (next: RecentQueues): void => {
  if (!owner) return;
  store.dispatch(setRecentQueues(next));
  write(owner, next);
};

/** The account was deleted: nothing of it stays on this device. */
export const eraseRecentQueues = (): void => {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Whatever is left there is only ever read back for the same account.
  }
};

const switchAccount = (userId: string | null) => {
  if (userId === owner) return;
  if (owner && !userId) {
    // Signed out before everything was sent (offline, say): that waits for the next sign-in.
    const unsent = unsentQueues(getRecentQueues());
    if (unsent.items.length || unsent.removed.length) write(owner, unsent);
    else eraseRecentQueues();
  }
  owner = userId;
  store.dispatch(setRecentQueues(userId ? read() : noRecentQueues));
};

let started = false;
/** Load the list, and follow the account and the app's other tabs. Once, at launch. */
export const startRecentQueues = (): void => {
  if (started) return;
  started = true;
  switchAccount(getCurrentUser()?.id ?? null);
  onAuthChange((user) => switchAccount(user?.id ?? null));
  window.addEventListener('storage', (e) => {
    if (e.key === KEY && owner) store.dispatch(setRecentQueues(read()));
  });
};
