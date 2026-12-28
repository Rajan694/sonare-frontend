import type { PlayerState, PlayingFrom, Track } from '../types';
import type { DeviceQueue } from '../../../shared/player/recentQueues';

export interface PlayerActions {
  patchPlayerState: (patch: Partial<PlayerState>) => void;
  togglePlay: () => void;
  seek: (positionMs: number) => void;
  playTrack: (track: Track, newQueue?: Track[], from?: PlayingFrom) => void;
  playShuffled: (tracks: Track[], from?: PlayingFrom) => void;
  playRecentQueue: (entry: DeviceQueue) => void;
  playAt: (index: number) => void;
  seekRatio: (ratio: number) => void;
  next: () => void;
  previous: () => void;
  skipToPrevious: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  playNext: (track: Track) => void;
  enqueue: (tracks: Track[]) => void;
  removeFromQueue: (i: number) => void;
  undoRemove: (track: Track, at: number) => void;
  moveInQueue: (from: number, to: number) => void;
  clearUpcoming: () => void;
  undoClear: (playId: number, dropped: Track[], listTotal: number | null) => void;
  undoReplace: () => void;
}
