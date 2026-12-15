import { create } from 'zustand';
import { Track } from '../data/types';
import {
  append,
  dropsQueue,
  insertNext,
  type PlayingFrom,
  positionOf,
  type QueueState,
  shuffledFrom,
  shuffleItems,
  stepIndex,
  upcomingIndex,
} from '../../../shared/player/queue';
import { showSnackbar } from './snackbar';
import i18n from '../i18n';

/**
 * Whether a song can play right now. AudioEngine sets it: offline, only songs on the phone
 * can. Next, Previous and the end of a song walk past the rest, as the desktop app does.
 */
let playable: (track: Track) => boolean = () => true;
export const setPlayableCheck = (check: (track: Track) => boolean): void => {
  playable = check;
};

type Stepping = QueueState<Track>;

/** The next entry in `delta`'s direction that can play, at most once round the queue; -1 if none. */
const playableIndex = (state: Stepping, delta: 1 | -1): number => {
  let { index } = state;
  for (let n = 0; n < state.queue.length; n++) {
    const at = stepIndex({ ...state, index }, delta);
    if (at < 0 || at === state.index) return -1;
    if (playable(state.queue[at])) return at;
    index = at;
  }
  return -1;
};

/** Songs lie ahead, but none of them can play: say so rather than skip into an error. */
const nothingPlayableAhead = (state: Stepping): boolean => stepIndex(state, 1) >= 0 && playableIndex(state, 1) < 0;

const sayNothingPlayable = () =>
  showSnackbar({
    title: i18n.t('common:toast.noDownloadedSongs'),
    subtitle: i18n.t('common:toast.noDownloadedSongsDesc'),
    icon: 'download',
  });

/** Where the queue came from, for Now Playing's "Playing from …" eyebrow (shared/player/queue). */
export type { PlayingFrom };

/** What's saved to bring the queue back after the app was closed (store/playerPersist.ts). */
export interface RestoredPlayer {
  queue: Track[];
  currentTrack: Track;
  /** Where currentTrack sits in the queue (a song can be in it more than once). */
  index?: number;
  positionMs: number;
  shuffle: boolean;
  repeat: 'off' | 'all' | 'one';
  playingFrom: PlayingFrom | null;
}

interface PlayerStore {
  currentTrack: Track | null;
  queue: Track[];
  /**
   * Where the current track sits in the queue. A song can be in a queue more than once, so
   * the position is tracked, never looked up by id.
   */
  index: number;
  /** Bumped each time a queue entry becomes the current one; the audio engine loads on it. */
  playId: number;
  isPlaying: boolean;
  positionMs: number;
  durationMs: number;
  buffering: boolean;
  error: string | null;
  shuffle: boolean;
  repeat: 'off' | 'all' | 'one';
  /** A seek the audio engine hasn't applied yet; the nonce makes repeat seeks distinct. */
  seekRequest: { ms: number; nonce: number } | null;
  playingFrom: PlayingFrom | null;
  /** Where the next load starts (a restored queue resumes mid-track); the engine clears it. */
  startAtMs: number | null;

  /**
   * Start `track`, with `queue` (defaults to just the track) as what plays after it; `shuffle`
   * turns shuffle on or off for it (left as it is by default). Replacing a queue that still had
   * songs lined up offers Undo (undoReplace).
   */
  playTrack: (track: Track, queue?: Track[], from?: PlayingFrom, shuffle?: boolean) => void;
  /** Bring back the queue the last playTrack replaced, at the song and position it was on. */
  undoReplace: () => void;
  /** Put back a saved queue, paused where it was left. */
  restore: (saved: RestoredPlayer) => void;
  setCurrentTrack: (track: Track | null) => void;
  /** Make the queue entry at `index` the current one. */
  playAt: (index: number) => void;
  /** Replace the queue; `index` is where the current track ends up (found by identity if left out). */
  setQueue: (queue: Track[], index?: number) => void;
  setIsPlaying: (isPlaying: boolean) => void;
  setPositionMs: (positionMs: number) => void;
  setDurationMs: (durationMs: number) => void;
  setBuffering: (buffering: boolean) => void;
  setError: (error: string | null) => void;
  /** Load the current track again after a playback error, from where it stopped. */
  retry: () => void;
  /** Clear a load error and load the song again, paused: Play then starts it at once. */
  reloadPaused: () => void;
  seekTo: (ms: number) => void;
  /** False when `track` is the song playing now, which stays where it is. */
  playNextInQueue: (track: Track) => boolean;
  /** The songs that really went in: ones already queued are skipped. */
  addToQueue: (track: Track | Track[]) => Track[];
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  playNext: () => void;
  /** The song Next would move to now (repeat one included), or null when there is none. */
  nextForSkip: () => Track | null;
  playPrevious: () => void;
  /** Called by the audio engine when a track finishes. */
  onTrackEnded: () => void;
  /** What plays after the current track by itself: null at the end of the queue or on repeat one. */
  upcomingTrack: () => Track | null;
  /** The queue position of upcomingTrack(), or -1. */
  upcomingIndex: () => number;
}

/** Fisher–Yates: every order equally likely. */
export const shuffleTracks = shuffleItems;

/** The queue playTrack last replaced, for Undo. */
interface Replaced {
  queue: Track[];
  index: number;
  positionMs: number;
  playingFrom: PlayingFrom | null;
  shuffle: boolean;
  isPlaying: boolean;
  /** The playId of the new queue: once anything else plays, Undo is gone. */
  playId: number;
}
let replaced: Replaced | null = null;

/** The snackbar offering Undo belongs to the queue playing now (other snackbars mustn't push it away). */
export const canUndoReplace = (): boolean => replaced !== null && replaced.playId === usePlayerStore.getState().playId;

export const usePlayerStore = create<PlayerStore>((set, get) => ({
  currentTrack: null,
  queue: [],
  index: 0,
  playId: 0,
  isPlaying: false,
  positionMs: 0,
  durationMs: 0,
  buffering: false,
  error: null,
  shuffle: false,
  repeat: 'off',
  seekRequest: null,
  playingFrom: null,
  startAtMs: null,

  playTrack: (track, queue, from, shuffleIt) => {
    let list = queue?.length ? queue : [track];
    let at = positionOf(list, track);
    if (at < 0) {
      list = [track, ...list];
      at = 0;
    }
    const before = get();
    const shuffle = shuffleIt ?? before.shuffle;
    // Starting another list drops the songs that were still lined up: offer them back.
    replaced = dropsQueue(before, list, before.playingFrom, from ?? null)
      ? {
          queue: before.queue,
          index: before.index,
          positionMs: before.positionMs,
          playingFrom: before.playingFrom,
          shuffle: before.shuffle,
          isPlaying: before.isPlaying,
          playId: before.playId + 1,
        }
      : null;
    if (replaced) {
      showSnackbar({
        title: i18n.t('common:toast.playingFrom', { name: from?.name || track.title }),
        subtitle: i18n.t('common:toast.queueReplaced'),
        icon: 'queue',
        action: { label: i18n.t('common:actions.undo'), onPress: () => get().undoReplace() },
      });
    }
    set({
      shuffle,
      playingFrom: from ?? null,
      startAtMs: null,
      currentTrack: track,
      queue: shuffle ? shuffledFrom(list, at) : list,
      index: shuffle ? 0 : at,
      playId: get().playId + 1,
      isPlaying: true,
      positionMs: 0,
      durationMs: track.durationMs ?? 0,
      error: null,
      // Restarts the track if it was already the current one.
      seekRequest: { ms: 0, nonce: Date.now() },
    });
  },

  undoReplace: () => {
    const back = replaced;
    replaced = null;
    // Only straight after the switch: once another song started, the old queue is history.
    if (!back || get().playId !== back.playId) return;
    const track = back.queue[back.index];
    if (!track) return;
    set({
      queue: back.queue,
      index: back.index,
      currentTrack: track,
      playingFrom: back.playingFrom,
      shuffle: back.shuffle,
      playId: back.playId + 1,
      isPlaying: back.isPlaying,
      positionMs: back.positionMs,
      durationMs: track.durationMs ?? 0,
      // Set even at 0, so a long track isn't "resumed" from an older point instead.
      startAtMs: back.positionMs,
      error: null,
      seekRequest: null,
    });
  },

  restore: (saved) =>
    set({
      queue: saved.queue,
      currentTrack: saved.currentTrack,
      index:
        saved.index !== undefined && saved.queue[saved.index] === saved.currentTrack
          ? saved.index
          : Math.max(0, positionOf(saved.queue, saved.currentTrack)),
      playId: get().playId + 1,
      positionMs: saved.positionMs,
      durationMs: saved.currentTrack.durationMs ?? 0,
      shuffle: saved.shuffle,
      repeat: saved.repeat,
      playingFrom: saved.playingFrom,
      startAtMs: saved.positionMs,
      isPlaying: false,
      error: null,
    }),

  setCurrentTrack: (currentTrack) => {
    const { queue, index, playId } = get();
    const at = currentTrack ? positionOf(queue, currentTrack, index) : -1;
    set({
      currentTrack,
      index: Math.max(0, at),
      playId: playId + 1,
      positionMs: 0,
      durationMs: currentTrack?.durationMs ?? 0,
      error: null,
    });
  },
  playAt: (at) => {
    const { queue, playId } = get();
    const track = queue[at];
    if (!track) return;
    set({
      currentTrack: track,
      index: at,
      playId: playId + 1,
      positionMs: 0,
      durationMs: track.durationMs ?? 0,
      error: null,
    });
  },
  setQueue: (queue, at) => {
    const { currentTrack, index } = get();
    const found = at ?? (currentTrack ? positionOf(queue, currentTrack, index) : 0);
    set({ queue, index: Math.max(0, Math.min(found, queue.length - 1)) });
  },
  setIsPlaying: (isPlaying) => set({ isPlaying }),
  setPositionMs: (positionMs) => set({ positionMs }),
  setDurationMs: (durationMs) => set({ durationMs }),
  setBuffering: (buffering) => set({ buffering }),
  setError: (error) => set({ error, ...(error && { isPlaying: false }) }),
  retry: () => {
    const { currentTrack, positionMs, playId } = get();
    if (!currentTrack) return;
    set({ error: null, isPlaying: true, startAtMs: positionMs > 0 ? positionMs : null, playId: playId + 1 });
  },
  reloadPaused: () => {
    const { currentTrack, positionMs, playId } = get();
    if (!currentTrack) return;
    set({ error: null, isPlaying: false, startAtMs: positionMs > 0 ? positionMs : null, playId: playId + 1 });
  },
  seekTo: (ms) => set({ positionMs: ms, seekRequest: { ms, nonce: Date.now() } }),

  playNextInQueue: (track) => {
    const { currentTrack } = get();
    if (!currentTrack) {
      get().playTrack(track);
      return true;
    }
    if (currentTrack.id === track.id) return false;
    set(insertNext(get(), [track]));
    return true;
  },

  addToQueue: (track) => {
    const tracks = Array.isArray(track) ? track : [track];
    if (tracks.length === 0) return [];
    if (!get().currentTrack) {
      get().playTrack(tracks[0], tracks);
      return tracks;
    }
    const before = get().queue.length;
    const next = append(get(), tracks);
    set(next);
    return next.queue.slice(before);
  },

  // Shuffling reorders the queue itself: the playing song first, the rest at random. Turning
  // it off keeps that order ("once a list is shuffled, it stays shuffled").
  toggleShuffle: () => {
    const { shuffle, queue, currentTrack, index } = get();
    set({
      shuffle: !shuffle,
      ...(!shuffle && currentTrack && queue[index] && { queue: shuffledFrom(queue, index), index: 0 }),
    });
  },

  cycleRepeat: () =>
    set((state) => ({
      repeat: state.repeat === 'off' ? 'all' : state.repeat === 'all' ? 'one' : 'off',
    })),

  playNext: () => {
    if (!get().currentTrack) return;
    if (nothingPlayableAhead(get())) return sayNothingPlayable();
    const at = playableIndex(get(), 1);
    if (at >= 0) get().playAt(at);
  },

  nextForSkip: () => {
    if (!get().currentTrack || nothingPlayableAhead(get())) return null;
    const at = playableIndex(get(), 1);
    return at < 0 ? null : get().queue[at];
  },

  playPrevious: () => {
    const { queue, currentTrack, positionMs } = get();
    if (!currentTrack || queue.length === 0) return;

    if (positionMs > 3000) {
      get().seekTo(0);
      return;
    }

    let prevIndex = get().index - 1;
    while (prevIndex >= 0 && !playable(queue[prevIndex])) prevIndex--;
    if (prevIndex < 0) {
      get().seekTo(0);
      return;
    }

    get().playAt(prevIndex);
  },

  upcomingIndex: () => {
    if (!get().currentTrack || upcomingIndex(get()) < 0) return -1;
    return playableIndex(get(), 1);
  },

  upcomingTrack: () => {
    const at = get().upcomingIndex();
    return at < 0 ? null : get().queue[at];
  },

  onTrackEnded: () => {
    const { repeat, queue, currentTrack, index } = get();
    if (repeat === 'one') return get().seekTo(0);
    const isLast = !currentTrack || index >= queue.length - 1;
    const stuck = !!currentTrack && nothingPlayableAhead(get());
    if ((isLast && repeat === 'off') || stuck) {
      if (stuck) sayNothingPlayable();
      set({ isPlaying: false });
      get().seekTo(0);
      return;
    }
    get().playNext();
  },
}));
