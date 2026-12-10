import type * as player from '../audio/player';

export type Playback = Omit<player.PlaybackStatus, 'positionMs'>;

export const withoutPosition = (s: player.PlaybackStatus): Playback => {
  const { trackId, playing, loading, durationMs, muxed, error, volume } = s;
  return { trackId, playing, loading, durationMs, muxed, error, volume };
};

export const samePlayback = (a: Playback, b: player.PlaybackStatus): boolean => {
  return (
    a.trackId === b.trackId &&
    a.playing === b.playing &&
    a.loading === b.loading &&
    a.durationMs === b.durationMs &&
    a.muxed === b.muxed &&
    a.error === b.error &&
    a.volume === b.volume
  );
};
