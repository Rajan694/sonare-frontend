import type { RecentQueue, RecentQueueSave } from '../apiTypes';
import {
  markRemoved,
  markSent,
  mergeAccountQueues,
  toQueueSave,
  type DeviceQueue,
  type RecentQueues,
} from '../player/recentQueues';
import { createPlaySync, isRejected } from './playSync';

/**
 * Keeps the device's recent queues and the account's the same, in both apps: sends what was saved
 * and removed here, then reads the account's list. Runs, retries and backoff are playSync's.
 */
export interface RecentQueuesSyncDeps {
  prepare?: () => Promise<void>;
  /** Online Mode, signed in and a network. */
  canSync: () => boolean;
  networkDown: () => boolean;
  /** Whose list it is: an answer that arrives after a switch of account is dropped. */
  userId: () => string | null;
  get: () => RecentQueues;
  set: (next: RecentQueues) => void;
  api: {
    list: () => Promise<{ items: RecentQueue[] }>;
    save: (id: string, queue: RecentQueueSave) => Promise<unknown>;
    remove: (id: string) => Promise<unknown>;
  };
}

type Job = { save: DeviceQueue } | { remove: string };

export const createRecentQueuesSync = (deps: RecentQueuesSyncDeps) => {
  let wanted = false;
  let reading = false;
  // Something was sent while the list was being read: that answer may not have it yet.
  let stale = false;

  const readAccount = async () => {
    if (reading) {
      stale = true;
      return;
    }
    reading = true;
    const user = deps.userId();
    try {
      const { items } = await deps.api.list();
      if (!stale && user && user === deps.userId()) deps.set(mergeAccountQueues(deps.get(), items));
    } catch {
      // The device's list stays; opening Recent queues asks again.
    } finally {
      reading = false;
    }
    if (stale) {
      stale = false;
      refresh();
    }
  };

  const run = async (job: Job) => {
    const user = deps.userId();
    let refused = false;
    try {
      if ('save' in job) await deps.api.save(job.save.id, toQueueSave(job.save));
      else await deps.api.remove(job.remove);
    } catch (e) {
      if (!isRejected(e)) throw e;
      refused = true;
    }
    if (user !== deps.userId()) return;
    deps.set('save' in job ? markSent(deps.get(), job.save, refused) : markRemoved(deps.get(), job.remove));
  };

  const sync = createPlaySync<Job>({
    prepare: deps.prepare,
    canSync: deps.canSync,
    networkDown: deps.networkDown,
    pending: () => {
      const { items, removed } = deps.get();
      const waiting = items.filter((q) => q.sync === 'waiting').reverse();
      return [...removed.map((remove) => ({ remove })), ...waiting.map((save) => ({ save }))];
    },
    upload: async (batch) => {
      stale = reading;
      for (const job of batch) await run(job);
    },
    // Each job marks its own result.
    remove: () => {},
    setSyncing: () => {},
    extra: {
      wanted: () => wanted,
      done: () => {
        if (!wanted) return;
        wanted = false;
        void readAccount();
      },
    },
  });

  /** Also reads the account's list: at launch, after signing in, and when Recent queues opens. */
  const refresh = (): void => {
    wanted = true;
    sync.requestSync();
  };

  return { ...sync, refresh };
};
