import type { PlayerState, PlayingFrom, Track } from '../types';
import { getCurrentUser, isAuthenticated } from './auth';
import { requestQueueSync } from './sync';
import { getRecentQueues, saveRecentQueues } from '../storage/recentQueues';
import i18n, { queueName } from '../i18n';
import { showToast } from '../store/toasts';
import {
  addRecentQueue,
  continuesQueue,
  putBackQueue,
  removeRecentQueue,
  toRecentQueue,
  type DeviceQueue,
} from '../../../shared/player/recentQueues';

/** The account hears of a removal once its Undo is gone (the toast shows for 6 seconds). */
const UNDO_MS = 7_000;

/**
 * Something else takes over the player: keep the queue it had. On the device first, then in the
 * account. Nothing is kept for guests, or when no song of the queue counted as a play.
 */
export const keepQueue = (played: PlayerState, positionMs: number, lastPlayedAt = Date.now()): void => {
  if (!isAuthenticated()) return;
  const entry = toRecentQueue({ ...played, positionMs }, lastPlayedAt);
  if (!entry) return;
  saveRecentQueues(addRecentQueue(getRecentQueues(), { ...entry, sync: 'waiting' }));
  requestQueueSync();
};

/**
 * `list` starts playing in place of `played`: keeps the old queue, and returns the new one's entry
 * id. That's the old one's when it's the same list again, otherwise none until a song is heard.
 */
export const replaceQueue = (
  played: PlayerState,
  positionMs: number,
  list: readonly Track[],
  from: PlayingFrom | null,
): string | null => {
  if (continuesQueue(played, list, from)) return played.recentId ?? null;
  keepQueue(played, positionMs);
  return null;
};

/** Removes a queue here and in the account, with Undo. */
export const forgetQueue = (entry: DeviceQueue): void => {
  saveRecentQueues(removeRecentQueue(getRecentQueues(), entry.id));
  setTimeout(requestQueueSync, UNDO_MS);
  const user = getCurrentUser()?.id;
  showToast({
    title: i18n.t('player:queuePanel.removedTitle', { title: queueName(entry) }),
    icon: 'trash',
    action: {
      label: i18n.t('common:actions.undo'),
      onClick: () => {
        if (getCurrentUser()?.id !== user) return;
        saveRecentQueues(putBackQueue(getRecentQueues(), entry));
        requestQueueSync();
      },
    },
  });
};
