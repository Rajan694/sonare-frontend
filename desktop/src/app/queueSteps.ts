import type { Mode, PlayerState, Track } from '../types';
import * as queueOps from '../../../shared/player/queue';
import { getLocalSnapshot, isAvailableOffline } from '../storage/local';
import type { MutableRefObject } from 'react';

export const canPlayHere = (t: Track, mode: Mode): boolean => {
  if (isAvailableOffline(t.id)) return true;
  return mode === 'online' && (t.source !== 'local' || !getLocalSnapshot().ready);
};

export type StepQueue = (prev: PlayerState, delta: 1 | -1) => PlayerState;

/**
 * Offline, only tracks on this device (local files, downloads, streams the cache kept) can play;
 * online, all but files that are on another device (a queue started on the phone can have them).
 */
export const playable = (modeRef: MutableRefObject<Mode>, t: Track) => {
  return canPlayHere(t, modeRef.current);
};

// Shuffle reorders the queue itself (shared/player/queue.ts), so the queue's order is the
// play order: Up next and the queue panel show what really comes next.
export const stepOnce = (prev: PlayerState, delta: 1 | -1): PlayerState => {
  const at = queueOps.stepIndex(prev, delta);
  return at < 0 ? prev : { ...prev, index: at, playId: prev.playId + 1 };
};

export const makeStepQueue = (modeRef: MutableRefObject<Mode>): StepQueue => {
  const stepQueue: StepQueue = (prev, delta) => {
    // Walk past anything that cannot play right now, at most once round the queue.
    let next = stepOnce(prev, delta);
    for (
      let guard = 0;
      guard < prev.queue.length && next !== prev && !playable(modeRef, next.queue[next.index]);
      guard++
    ) {
      const after = stepOnce(next, delta);
      if (after === next) return prev;
      next = after;
    }
    return next !== prev && playable(modeRef, next.queue[next.index]) ? next : prev;
  };
  return stepQueue;
};
