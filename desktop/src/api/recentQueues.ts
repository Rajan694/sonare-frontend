import type { PlayerState, PlayingFrom, Track } from '../types';
import { isAuthenticated } from './auth';
import { requestQueueSync } from './sync';
import { getRecentQueues, saveRecentQueues } from '../storage/recentQueues';
import { addRecentQueue, continuesQueue, removeRecentQueue, toRecentQueue } from '../../../shared/player/recentQueues';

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

export const forgetQueue = (id: string): void => {
  saveRecentQueues(removeRecentQueue(getRecentQueues(), id));
  requestQueueSync();
};
