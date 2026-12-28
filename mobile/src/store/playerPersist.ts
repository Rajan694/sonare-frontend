import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from '../data/api';
import { useAuthStore } from '../data/auth';
import type { Track } from '../data/types';
import { accountHeader, readListTotal, readPlayingFrom } from '../../../shared/player/savedQueue';
import { continuesQueue } from '../../../shared/player/recentQueues';
import { playedQueue, usePlayerStore, type PlayingFrom, type RestoredPlayer } from './player';
import { keepQueue } from './recentQueues';

/**
 * Brings the queue back after the app process was killed: the queue, the current track,
 * where it was, shuffle / repeat and where it was playing from. Saved on the phone (works
 * for guests and offline) and, signed in, to the account (PUT /me/player-state). The
 * account's copy wins when it is newer and nothing has played yet: a fresh install, or a
 * queue carried on from the desktop app.
 */

const STORAGE_KEY = 'sonare.playerState';
/** Enough for any real queue; keeps the saved blob small. */
const MAX_QUEUE = 300;
const SAVE_DELAY_MS = 1000;
const POSITION_EVERY_MS = 5000;
const ACCOUNT_DELAY_MS = 8000;
/** While music just plays on, the account gets the position this often: not a request every few seconds. */
const ACCOUNT_POSITION_MS = 60_000;

interface Saved {
  queue: Track[];
  currentId: string;
  /** Where the current track is in `queue`; older saves only have currentId. */
  index?: number;
  positionMs: number;
  shuffle: boolean;
  repeat: 'off' | 'all' | 'one';
  playingFrom: PlayingFrom | null;
  /** The queue's entry in Recent queues. */
  recentId?: string | null;
  /** How many songs its list has, while only part of them is in the queue. */
  listTotal?: number | null;
  /** When it was saved (epoch ms); older saves have none. */
  savedAt?: number;
}

const isTrack = (t: unknown): t is Track =>
  !!t && typeof t === 'object' && typeof (t as Track).id === 'string' && typeof (t as Track).title === 'string';

const toRestored = (saved: Partial<Saved>): RestoredPlayer | null => {
  const queue = Array.isArray(saved.queue) ? saved.queue.filter(isTrack) : [];
  const atIndex = typeof saved.index === 'number' ? queue[saved.index] : undefined;
  const index = atIndex?.id === saved.currentId ? saved.index! : queue.findIndex((t) => t.id === saved.currentId);
  const currentTrack = queue[index];
  if (!currentTrack) return null;
  return {
    queue,
    currentTrack,
    index,
    positionMs: typeof saved.positionMs === 'number' && saved.positionMs > 0 ? saved.positionMs : 0,
    shuffle: saved.shuffle === true,
    repeat: saved.repeat === 'all' || saved.repeat === 'one' ? saved.repeat : 'off',
    playingFrom: readPlayingFrom(saved.playingFrom),
    // A guest has no recent queues: what an account left behind stays that account's.
    recentId: typeof saved.recentId === 'string' && useAuthStore.getState().status !== 'guest' ? saved.recentId : null,
    listTotal: readListTotal(saved.listTotal),
  };
};

const snapshot = (): Saved | null => {
  const s = usePlayerStore.getState();
  if (!s.currentTrack) return null;
  // Keep the window around the current track when the queue is very long.
  const at = s.index;
  const start = Math.max(0, Math.min(at - 50, s.queue.length - MAX_QUEUE));
  const queue = s.queue.length ? s.queue.slice(start, start + MAX_QUEUE) : [s.currentTrack];
  return {
    queue,
    currentId: s.currentTrack.id,
    index: s.queue.length ? at - start : 0,
    positionMs: Math.round(s.positionMs),
    shuffle: s.shuffle,
    repeat: s.repeat,
    playingFrom: s.playingFrom,
    recentId: s.recentId,
    listTotal: s.listTotal,
    savedAt: Date.now(),
  };
};

/** When the queue on show was saved; the account's copy must be newer to replace it. */
let shownSavedAt = 0;
/** Something played since launch: a queue saved elsewhere no longer replaces it. */
let playedSinceLaunch = false;

let saveTimer: ReturnType<typeof setTimeout> | undefined;
let accountTimer: ReturnType<typeof setTimeout> | undefined;
/** When the account's copy is due; 0 when nothing waits. */
let accountDue = 0;
/** Something other than the position changed since the last save. */
let moreThanPosition = false;
let lastPositionSave = 0;
/**
 * A song asked to play but not heard yet (its playId). Nothing is saved until it sounds: a
 * play that fails (offline, a dead stream) would otherwise replace the resume point, and
 * Continue listening on every device, with a song at 0:00 that never played.
 */
let awaitingSound: number | null = null;

const saveToAccount = () => {
  clearTimeout(accountTimer);
  accountDue = 0;
  const saved = snapshot();
  if (!saved || useAuthStore.getState().status !== 'signedIn') return;
  const index = saved.index ?? saved.queue.findIndex((t) => t.id === saved.currentId);
  const current = saved.queue[index];
  api
    .savePlayerState({
      trackRef: current?.source === 'server' ? { kind: 'server', id: current.id } : null,
      positionMs: saved.positionMs,
      // The account keeps the tracks themselves, so another install can rebuild the queue.
      queue: [accountHeader(saved), ...saved.queue],
      index: Math.max(0, index),
      shuffle: saved.shuffle,
      repeat: saved.repeat,
    })
    .catch(() => {});
};

/** The account's copy, at the latest after `delayMs`. A save already due sooner covers this change too. */
const saveToAccountWithin = (delayMs: number) => {
  const due = Date.now() + delayMs;
  if (accountDue && accountDue <= due) return;
  clearTimeout(accountTimer);
  accountDue = due;
  accountTimer = setTimeout(saveToAccount, delayMs);
};

const saveNow = () => {
  clearTimeout(saveTimer);
  const delayMs = moreThanPosition ? ACCOUNT_DELAY_MS : ACCOUNT_POSITION_MS;
  moreThanPosition = false;
  const saved = snapshot();
  if (saved) AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(saved)).catch(() => {});
  else AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
  if (!saved || useAuthStore.getState().status !== 'signedIn') return;
  saveToAccountWithin(delayMs);
  // Paused with the screen off: nothing would come by to send it later.
  if (AppState.currentState === 'background' && !usePlayerStore.getState().isPlaying) saveToAccount();
};

/** The queue, the entry or the position changed (`playedOn`: just the song playing on): save a moment later. */
const saveSoon = (playedOn = false) => {
  if (!playedOn) moreThanPosition = true;
  lastPositionSave = Date.now();
  clearTimeout(saveTimer);
  // Timers stop while the app is in the background.
  if (AppState.currentState === 'background') saveNow();
  else saveTimer = setTimeout(saveNow, SAVE_DELAY_MS);
};

const restoreFromPhone = async (): Promise<boolean> => {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    const saved = raw ? (JSON.parse(raw) as Partial<Saved>) : null;
    const restored = saved ? toRestored(saved) : null;
    if (!restored || usePlayerStore.getState().currentTrack) return !!restored;
    shownSavedAt = typeof saved?.savedAt === 'number' ? saved.savedAt : 0;
    usePlayerStore.getState().restore(restored);
    return true;
  } catch {
    return false;
  }
};

const restoreFromAccount = async () => {
  if (playedSinceLaunch) return;
  try {
    const state = await api.playerState();
    // With a queue on show, only a newer one replaces it.
    if (usePlayerStore.getState().currentTrack && (state.updatedAt ?? 0) <= shownSavedAt) return;
    const [meta, ...rest] = Array.isArray(state.queue) ? state.queue : [];
    const queue = (isTrack(meta) ? [meta, ...rest] : rest).filter(isTrack);
    const index = queue[state.index] ? state.index : 0;
    const current = queue[index];
    const head = isTrack(meta)
      ? null
      : (meta as { playingFrom?: PlayingFrom; recentId?: string; listTotal?: number } | undefined);
    const restored = current
      ? toRestored({
          queue,
          currentId: current.id,
          index,
          positionMs: state.positionMs,
          shuffle: state.shuffle,
          repeat: state.repeat,
          playingFrom: head?.playingFrom ?? null,
          recentId: head?.recentId,
          listTotal: head?.listTotal,
        })
      : null;
    // Something started playing while this was loading: that wins.
    if (!restored || playedSinceLaunch) return;
    // The queue this phone was on isn't lost to the one another device played since.
    const shown = playedQueue();
    const same = shown.recentId ? shown.recentId === restored.recentId : false;
    if (!same && !continuesQueue(shown, restored.queue, restored.playingFrom)) keepQueue(shown, shownSavedAt);
    shownSavedAt = state.updatedAt ?? 0;
    usePlayerStore.getState().restore(restored);
  } catch {
    // Offline or nothing saved.
  }
};

let wired = false;

/** Called once by the audio engine. */
export const watchPlayerPersistence = (): void => {
  if (wired) return;
  wired = true;

  let account = useAuthStore.getState().user?.id;
  useAuthStore.subscribe(({ status, user }) => {
    if (status === 'loading') return;
    // The queue's entry belongs to the account that just left; a guest has none.
    const left = !!account && user?.id !== account;
    if ((left || status === 'guest') && usePlayerStore.getState().recentId) usePlayerStore.setState({ recentId: null });
    account = user?.id;
  });

  restoreFromPhone().then(() => {
    // Signed in, the account may hold a newer queue: this phone's last install, or another device.
    const tryAccount = () => {
      if (useAuthStore.getState().status === 'signedIn') restoreFromAccount();
    };
    tryAccount();
    useAuthStore.subscribe((state, prev) => {
      if (state.status === 'signedIn' && prev.status !== 'signedIn') tryAccount();
    });
  });

  usePlayerStore.subscribe((state, prev) => {
    if (state.isPlaying && !prev.isPlaying) playedSinceLaunch = true;
    // Paused (a restored queue, Next while paused) there is no sound to wait for.
    if (state.playId !== prev.playId) awaitingSound = state.isPlaying ? state.playId : null;
    if (awaitingSound === state.playId) {
      const heard =
        state.isPlaying &&
        !state.buffering &&
        !state.error &&
        state.positionMs > 0 &&
        state.positionMs !== prev.positionMs;
      if (!heard) return;
      awaitingSound = null;
      saveSoon();
      return;
    }
    const changed =
      state.playId !== prev.playId ||
      state.index !== prev.index ||
      state.queue !== prev.queue ||
      state.shuffle !== prev.shuffle ||
      state.repeat !== prev.repeat ||
      state.playingFrom !== prev.playingFrom ||
      state.recentId !== prev.recentId ||
      state.listTotal !== prev.listTotal ||
      state.isPlaying !== prev.isPlaying;
    const positionDue = state.positionMs !== prev.positionMs && Date.now() - lastPositionSave >= POSITION_EVERY_MS;
    if (changed || positionDue) saveSoon(!changed);
    // With the screen off no timer runs, but the song's progress still arrives here.
    if (accountDue && Date.now() >= accountDue) saveToAccount();
  });
};
