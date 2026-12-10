import { useEffect, useState } from 'react';
import type { Track } from '../types';
import type { MutableRefObject } from 'react';
import type { Mode, PlayerState } from '../types';
import { createAutoplay } from '../../../shared/player/autoplay';
import { api } from '../api/api';
import { getDevicePrefs } from '../storage/devicePrefs';
import * as queueOps from '../../../shared/player/queue';

export const useAutoplay = ({
  playerState,
  playerStateRef,
  setPlayerState,
  modeRef,
}: {
  playerState: PlayerState;
  playerStateRef: MutableRefObject<PlayerState>;
  setPlayerState: React.Dispatch<React.SetStateAction<PlayerState>>;
  modeRef: MutableRefObject<Mode>;
}) => {
  // When the queue is about to run out, similar songs are added (audit I11).
  const [autoplay] = useState(() =>
    createAutoplay<Track>({
      fetchRelated: (id) => api.getRelatedTracks(id),
      getState: () => playerStateRef.current,
      append: (tracks) => setPlayerState((prev) => queueOps.append(prev, tracks)),
      enabled: () => getDevicePrefs().autoplaySimilar && modeRef.current === 'online',
    }),
  );
  useEffect(() => {
    void autoplay.check();
  }, [autoplay, playerState.index, playerState.queue, playerState.repeat]);
  useEffect(() => () => autoplay.reset(), [autoplay]);
};
