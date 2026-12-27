import { getCurrentUser, onAuthChange } from '../api/auth';
import { store } from '../store';
import { setRecentQueues } from '../store/recentQueuesSlice';
import { noRecentQueues, readRecentQueues, type RecentQueues } from '../../../shared/player/recentQueues';

/**
 * This device's copy of the account's recent queues: in localStorage with the account it belongs
 * to, and in the store for the screens. Signing out deletes it; the account keeps its own.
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

export const getRecentQueues = (): RecentQueues => store.getState().recentQueues;

/** Guests have no recent queues, so nothing is kept without an account. */
export const saveRecentQueues = (next: RecentQueues): void => {
  if (!owner) return;
  store.dispatch(setRecentQueues(next));
  try {
    localStorage.setItem(KEY, JSON.stringify({ userId: owner, ...next }));
  } catch {
    // Storage full or blocked: the list lasts until the app closes, and the account has it.
  }
};

const switchAccount = (userId: string | null) => {
  if (userId === owner) return;
  owner = userId;
  if (!userId) {
    try {
      localStorage.removeItem(KEY);
    } catch {
      // Whatever is left there is only ever read back for the same account.
    }
  }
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
