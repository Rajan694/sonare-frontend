import { useEffect } from 'react';
import type { Track } from '../types';
import type { MutableRefObject } from 'react';
import * as player from '../audio/player';
import { bindMediaSession, showInMediaSession } from '../audio/mediaSession';
import { bindMpris, showInMpris } from '../audio/mpris';
import { bindTray, showInTray } from '../neutralino';
import type { PlayerActions } from './playerActionsTypes';

export const useMediaControls = ({
  actionsRef,
  currentTrack,
  playing,
}: {
  actionsRef: MutableRefObject<PlayerActions>;
  currentTrack: Track | null;
  playing: boolean;
}) => {
  // Lock screen, notification and media-key controls; on Linux the media keys come through
  // MPRIS (audio/mpris.ts).
  useEffect(() => {
    const controls = {
      play: () => {
        if (!player.getStatus().playing) actionsRef.current.togglePlay();
      },
      pause: () => player.pause(),
      next: () => actionsRef.current.next(),
      previous: () => actionsRef.current.previous(),
      seekTo: (positionMs: number) => actionsRef.current.seek(positionMs),
    };
    const unbindSession = bindMediaSession(controls);
    const unbindMpris = bindMpris(controls);
    return () => {
      unbindSession();
      unbindMpris();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- actionsRef is the ref App owns; bind once
  }, []);

  useEffect(() => {
    showInMediaSession(currentTrack, playing);
    showInMpris(currentTrack, playing);
  }, [currentTrack, playing]);

  // The same controls in the window's tray menu.
  useEffect(() => {
    return bindTray({
      togglePlay: () => actionsRef.current.togglePlay(),
      next: () => actionsRef.current.next(),
      previous: () => actionsRef.current.previous(),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- actionsRef is the ref App owns; bind once
  }, []);

  useEffect(() => showInTray(currentTrack, playing), [currentTrack, playing]);
};
