import { useEffect } from 'react';
import type { PlayerState } from '../types';
import * as player from '../audio/player';
import { resumeAt } from '../storage/resumePoints';
import type { StepQueue } from './queueSteps';

export const useNextTrack = ({
  playerState,
  currentTrack,
  stepQueue,
}: {
  playerState: PlayerState;
  currentTrack: import('../types').Track | null;
  stepQueue: StepQueue;
}) => {
  // What plays after this by itself, so the engine can prepare it (gapless, crossfade, or just
  // its stream looked up ahead).
  const following = playerState.repeat === 'one' ? null : stepQueue(playerState, 1);
  // A long track left part-way isn't started gaplessly from 0: it loads by itself, from its point.
  const upcoming =
    following && following !== playerState && !resumeAt(following.queue[following.index].id)
      ? following.queue[following.index]
      : null;
  useEffect(() => {
    player.setNext(upcoming ? { id: upcoming.id, album: upcoming.album ?? null } : null, currentTrack?.album ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the next song's id and album decide the preload, not the object
  }, [upcoming?.id, upcoming?.album, currentTrack?.album]);
};
