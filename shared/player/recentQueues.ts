import type { RecentQueue, RecentQueueSave, Track } from '../apiTypes';
import type { Translator } from '../i18n/errorText';
import {
  asChosen,
  isAutoplayAdded,
  playingFromName,
  samePlayingFrom,
  shuffleItems,
  type PlayingFrom,
  type QueueState,
} from './queue';
import { readPlayingFrom, isSavedTrack } from './savedQueue';

/**
 * Recent queues: the queues played before the current one, so starting another song doesn't
 * lose the old queue. Both apps keep the last 10 on the device and in the account, each with 10
 * songs; a playlist, album or library list also keeps its link, so the rest can be loaded again.
 * The rules here match the backend's (routes/me/queues.ts).
 */

export const MAX_RECENT_QUEUES = 10;
export const MAX_RECENT_SONGS = 10;
/** An online queue that shares this much of another one is the same queue, played again. */
const SAME_QUEUE = 0.8;
/** With at least this much of its songs left, a queue keeps the name the AI gave it. */
const SAME_NAME = 0.5;
/** A song stopped this close to its end was played to its end. */
const ENDED_MS = 2_000;
const MAX_NAME = 80;

/** A recent queue as the device keeps it. */
export interface DeviceQueue extends RecentQueue {
  /**
   * `waiting`: not in the account yet. `refused`: the account won't take it, so it stays on this
   * device. Neither: the account had it, so when it's gone there, it was removed on another device.
   */
  sync?: 'waiting' | 'refused';
}

export interface RecentQueues {
  /** Newest first. */
  items: DeviceQueue[];
  /** Removed here, not yet in the account. */
  removed: string[];
}

export const noRecentQueues: RecentQueues = { items: [], removed: [] };

/** A queue as the player holds it, with the position it stopped at. */
export interface PlayedQueue<T> extends QueueState<T> {
  positionMs: number;
  playingFrom: PlayingFrom | null;
  /** Its entry's id, made when one of its songs first counted as a play. */
  recentId?: string | null;
  /** How many songs its list has, when it was reopened and the rest of them hasn't loaded. */
  listTotal?: number | null;
}

/** The apps make the ids. A v4 UUID; Math.random is enough for one user's 10 queues. */
export const newRecentId = (): string =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    return (c === 'x' ? r : (r & 3) | 8).toString(16);
  });

/**
 * Which list a queue came from, the same on every device: 'playlist:<id>',
 * 'library:library:library.liked'. Null for a queue made from online songs (Search, Home), which
 * has no list to go back to.
 */
export const queueSourceKey = (from: PlayingFrom | null | undefined): string | null => {
  if (!from) return null;
  const kind = from.kind.toLowerCase();
  if (from.id) return `${kind}:${from.id}`.slice(0, 300);
  return kind === 'library' && from.nameKey ? `${kind}:${from.nameKey}`.slice(0, 300) : null;
};

/** Lists the rest of a reopened queue loads from; every other queue is only the songs kept. */
const LINKED = ['playlist', 'album', 'artist', 'library', 'folder'];

const isLinked = (from: PlayingFrom | null): boolean =>
  !!from && queueSourceKey(from) !== null && LINKED.includes(from.kind.toLowerCase());

/** How much of the longer list the two have in common, 0 to 1. */
const overlap = (a: readonly { id: string }[], b: readonly { id: string }[]): number => {
  const ids = new Set(a.map((t) => t.id));
  const other = new Set(b.map((t) => t.id));
  const shared = [...other].filter((id) => ids.has(id)).length;
  return shared / Math.max(ids.size, other.size, 1);
};

/** The song at `index` and the next 9; when fewer are left, the songs just before fill the gap. */
export const pickSongs = <T>(queue: readonly T[], index: number): { tracks: T[]; position: number } => {
  const start = Math.max(0, Math.min(index, queue.length - MAX_RECENT_SONGS));
  return { tracks: queue.slice(start, start + MAX_RECENT_SONGS), position: index - start };
};

type QueuePart<T> = Pick<PlayedQueue<T>, 'queue' | 'index' | 'playingFrom' | 'listTotal'>;

/** The queue playing now, as far as its row in the list needs it. */
export type PlayingQueue = QueuePart<Track> & { recentId?: string | null };

/**
 * The songs that belong to a queue, and where it is in them. Autoplay's songs aren't part of a
 * playlist or album; in a queue with no list to go back to, those already reached are. `index` is
 * -1 when only Autoplay's songs were left to play: the queue itself was over.
 */
const ownSongs = <T extends { autoplay?: true }>({ queue, index, playingFrom }: QueuePart<T>) => {
  const linked = isLinked(playingFrom);
  const own = (t: T, i: number) => !isAutoplayAdded(t) || (!linked && i <= index);
  const at = queue.findIndex((t, i) => i >= index && own(t, i));
  return { songs: queue.filter(own), index: at < 0 ? -1 : queue.slice(0, at).filter(own).length };
};

/** How many songs the queue is shown with: its own, or its list's while the rest isn't loaded. */
export const ownSongCount = (played: QueuePart<Track>): number => {
  const { length } = ownSongs(played).songs;
  // Nothing but Autoplay's songs left (its own were removed): those are the queue now.
  if (!length) return played.queue.length;
  return isLinked(played.playingFrom) ? Math.max(length, played.listTotal ?? 0) : length;
};

/**
 * Starting `list` carries on the queue already playing: another song of the same playlist, or of
 * the same search results. It then keeps its entry instead of becoming a new one.
 */
export const continuesQueue = <T extends { id: string; autoplay?: true }>(
  playing: { queue: readonly T[]; playingFrom: PlayingFrom | null },
  list: readonly T[],
  from: PlayingFrom | null,
): boolean => {
  if (!playing.queue.length) return false;
  const key = queueSourceKey(from);
  if (key !== queueSourceKey(playing.playingFrom)) return false;
  if (key) return true;
  // Autoplay adds to an online queue: only what it was started with can be compared.
  if (from && playing.playingFrom && samePlayingFrom(from, playing.playingFrom)) {
    const ids = new Set(playing.queue.map((t) => t.id));
    return list.filter((t) => ids.has(t.id)).length >= list.length * SAME_QUEUE;
  }
  const chosen = (songs: readonly T[]) => songs.filter((t) => !isAutoplayAdded(t));
  return overlap(chosen(playing.queue), chosen(list)) >= SAME_QUEUE;
};

/** The two artists heard most in `tracks`, the earlier one first on a tie. */
const mainArtists = (tracks: readonly Track[]): string[] => {
  const counts = new Map<string, number>();
  for (const t of tracks) {
    const artist = t.artist?.trim();
    if (artist) counts.set(artist, (counts.get(artist) ?? 0) + 1);
  }
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([artist]) => artist);
};

/**
 * The name a queue has at once: its list's own, else what was searched for (already in quotes),
 * else its two main artists. The AI's name replaces the last two in the background.
 */
export const instantName = (from: PlayingFrom | null, tracks: readonly Track[]): string => {
  const listed = queueSourceKey(from) !== null || (from?.kind === 'Search' && !from.nameKey);
  const name = (listed && from?.name.trim()) || mainArtists(tracks).join(', ') || tracks[0]?.title.trim() || '–';
  return name.length > MAX_NAME ? `${name.slice(0, MAX_NAME - 1).trimEnd()}…` : name;
};

/** A queue's name to show: in today's app language when the app itself wrote it ("Liked Songs"). */
export const queueName = (
  i18n: Pick<Translator, 't' | 'exists'>,
  q: Pick<RecentQueue, 'name' | 'nameState' | 'playingFrom'>,
): string => (q.nameState === 'given' && q.playingFrom?.nameKey ? playingFromName(i18n, q.playingFrom) : q.name);

/** The same for the queue playing now: its entry's name when it has one already. */
export const playingQueueName = (
  i18n: Pick<Translator, 't' | 'exists'>,
  played: PlayingQueue,
  items: readonly DeviceQueue[],
): string => {
  const { playingFrom, recentId } = played;
  const entry = items.find((q) => q.id === recentId);
  if (entry) return queueName(i18n, entry);
  const { songs, index } = ownSongs(played);
  return queueName(i18n, {
    name: instantName(playingFrom, pickSongs(songs, Math.max(0, index)).tracks),
    nameState: queueSourceKey(playingFrom) ? 'given' : 'pending',
    playingFrom,
  });
};

/**
 * The entry for a queue something else is taking over from, or null when there's nothing to
 * keep: no song of it counted as a play.
 */
export const toRecentQueue = (played: PlayedQueue<Track>, lastPlayedAt: number): RecentQueue | null => {
  const { queue, index, playingFrom, recentId } = played;
  const current = queue[index];
  if (!current || !recentId) return null;
  const own = ownSongs(played);
  if (!own.songs.length) return null;
  // Played to its end: opened again, it starts from the first song. Autoplay moving on is the
  // end too, unless songs of the queue's own still follow.
  const ended =
    own.index < 0 ||
    (index === queue.length - 1 &&
      played.repeat === 'off' &&
      !!current.durationMs &&
      played.positionMs >= current.durationMs - ENDED_MS);
  const { tracks, position } = pickSongs(own.songs, ended ? 0 : own.index);
  // A song of its own that comes later starts from the beginning.
  const stopped = !ended && own.songs[own.index] === current;
  const sourceKey = queueSourceKey(playingFrom);
  return {
    id: recentId,
    sourceKey,
    playingFrom,
    tracks: tracks.map(asChosen),
    trackCount: isLinked(playingFrom) ? ownSongCount(played) : tracks.length,
    position,
    positionMs: stopped ? Math.max(0, Math.round(played.positionMs)) : 0,
    shuffle: played.shuffle,
    repeat: played.repeat,
    name: instantName(playingFrom, tracks),
    nameState: sourceKey ? 'given' : 'pending',
    lastPlayedAt,
  };
};

const sameEntry = (a: RecentQueue, b: RecentQueue): boolean =>
  a.id === b.id ||
  (a.sourceKey !== null || b.sourceKey !== null
    ? a.sourceKey === b.sourceKey
    : overlap(a.tracks, b.tracks) >= SAME_QUEUE);

/** Adds a queue, in place of an earlier entry for the same one; the one played longest ago drops out. */
export const addRecentQueue = (state: RecentQueues, entry: DeviceQueue): RecentQueues => {
  const same = state.items.filter((q) => sameEntry(q, entry));
  // Played since on another device: this one has nothing newer to say.
  if (same.some((q) => q.lastPlayedAt > entry.lastPlayedAt)) return state;
  const named =
    entry.nameState === 'pending'
      ? same.find((q) => q.nameState === 'ai' && overlap(q.tracks, entry.tracks) >= SAME_NAME)
      : undefined;
  const added: DeviceQueue = named ? { ...entry, name: named.name, nameState: 'ai' } : entry;
  return {
    items: [added, ...state.items.filter((q) => !same.includes(q))]
      .sort((a, b) => b.lastPlayedAt - a.lastPlayedAt)
      .slice(0, MAX_RECENT_QUEUES),
    removed: state.removed.filter((id) => id !== entry.id),
  };
};

export const removeRecentQueue = (state: RecentQueues, id: string): RecentQueues => {
  const entry = state.items.find((q) => q.id === id);
  if (!entry) return state;
  // Also sent when it was still waiting: that upload may be under way right now.
  const inAccount = entry.sync !== 'refused' && !state.removed.includes(id);
  return {
    items: state.items.filter((q) => q !== entry),
    removed: inAccount ? [...state.removed, id] : state.removed,
  };
};

/**
 * Undo of a removal. Sent again in any case: the account may have dropped it by now. Nothing
 * changes when the same list was played since, which has an entry of its own.
 */
export const putBackQueue = (state: RecentQueues, entry: DeviceQueue): RecentQueues =>
  addRecentQueue(state, { ...entry, sync: entry.sync === 'refused' ? 'refused' : 'waiting' });

/** What must outlast signing out: queues and removals the account hasn't been told about. */
export const unsentQueues = (state: RecentQueues): RecentQueues => ({
  items: state.items.filter((q) => q.sync === 'waiting'),
  removed: state.removed,
});

/** What the account said to one save; a newer save of the same queue still waits. */
export const markSent = (state: RecentQueues, sent: DeviceQueue, refused = false): RecentQueues => ({
  ...state,
  items: state.items.map((q) =>
    q.id === sent.id && q.lastPlayedAt === sent.lastPlayedAt ? { ...q, sync: refused ? 'refused' : undefined } : q,
  ),
});

export const markRemoved = (state: RecentQueues, id: string): RecentQueues => ({
  ...state,
  removed: state.removed.filter((r) => r !== id),
});

/** The account's list with what only this device knows: queues not sent yet, and removals. */
export const mergeAccountQueues = (state: RecentQueues, account: readonly RecentQueue[]): RecentQueues => {
  const own = new Map(state.items.map((q) => [q.id, q]));
  const items = account
    .filter((q) => !state.removed.includes(q.id))
    .map((q): DeviceQueue => {
      // The device's own copy of the songs also knows where their files are.
      const mine = own.get(q.id);
      return mine && mine.tracks.length === q.tracks.length && mine.tracks.every((t, i) => t.id === q.tracks[i].id)
        ? { ...q, tracks: mine.tracks }
        : q;
    });
  return state.items
    .filter((q) => q.sync)
    .reduceRight<RecentQueues>((all, q) => addRecentQueue(all, q), { items, removed: state.removed });
};

/** The list to show: without the queue playing now, which has a row of its own. */
export const earlierQueues = (
  items: readonly DeviceQueue[],
  playing: { playingFrom: PlayingFrom | null; recentId?: string | null },
): DeviceQueue[] => {
  const key = queueSourceKey(playing.playingFrom);
  return items.filter((q) => q.id !== playing.recentId && (!key || q.sourceKey !== key));
};

/** PUT /me/queues/:id. */
export const toQueueSave = (q: DeviceQueue): RecentQueueSave => ({
  sourceKey: q.sourceKey,
  playingFrom: q.playingFrom,
  tracks: q.tracks,
  trackCount: q.trackCount,
  position: q.position,
  positionMs: q.positionMs,
  shuffle: q.shuffle,
  repeat: q.repeat,
  name: q.name,
  lastPlayedAt: q.lastPlayedAt,
});

/**
 * Puts the rest of a reopened list around the 10 songs it started with: the songs before them in
 * front, the others behind. Shuffled, the others follow in a random order. The songs already in
 * the queue stay where they are, so whatever was changed meanwhile survives; `started` is what it
 * started with, so a song removed since doesn't come back.
 */
export const joinRest = <T extends { id: string }, S extends QueueState<T>>(
  state: S,
  list: readonly T[],
  started: readonly { id: string }[] = [],
): S => {
  const playing = state.queue[state.index];
  if (!playing) return state;
  const known = new Set([...started, ...state.queue].map((t) => t.id));
  const missing = (songs: readonly T[]) => songs.filter((t) => !known.has(t.id));
  if (state.shuffle) return { ...state, queue: [...state.queue, ...shuffleItems(missing(list))] };
  const at = list.findIndex((t) => t.id === playing.id);
  const before = at < 0 ? [] : missing(list.slice(0, at));
  const after = missing(at < 0 ? list : list.slice(at + 1));
  return {
    ...state,
    queue: [...before, ...state.queue, ...after],
    index: state.index + before.length,
  };
};

const readEntry = (raw: unknown): DeviceQueue | null => {
  const q = raw as Partial<DeviceQueue> | null;
  if (!q || typeof q !== 'object' || typeof q.id !== 'string' || typeof q.name !== 'string') return null;
  if (!Array.isArray(q.tracks) || typeof q.lastPlayedAt !== 'number') return null;
  const tracks = q.tracks.filter(isSavedTrack) as Track[];
  if (!tracks.length) return null;
  const position = typeof q.position === 'number' && tracks[q.position] ? q.position : 0;
  return {
    id: q.id,
    sourceKey: typeof q.sourceKey === 'string' ? q.sourceKey : null,
    playingFrom: readPlayingFrom(q.playingFrom),
    tracks: tracks.slice(0, MAX_RECENT_SONGS),
    trackCount: typeof q.trackCount === 'number' ? q.trackCount : tracks.length,
    position,
    positionMs: typeof q.positionMs === 'number' && q.positionMs > 0 ? q.positionMs : 0,
    shuffle: q.shuffle === true,
    repeat: q.repeat === 'all' || q.repeat === 'one' ? q.repeat : 'off',
    name: q.name,
    nameState: q.nameState === 'given' || q.nameState === 'ai' ? q.nameState : 'pending',
    lastPlayedAt: q.lastPlayedAt,
    ...(q.sync === 'waiting' || q.sync === 'refused' ? { sync: q.sync } : {}),
  };
};

/** The device's saved list read back: `userId`'s only, and without damaged entries. */
export const readRecentQueues = (raw: unknown, userId: string | null | undefined): RecentQueues => {
  const s = raw as { userId?: unknown; items?: unknown; removed?: unknown } | null;
  if (!s || typeof s !== 'object' || !userId || s.userId !== userId) return noRecentQueues;
  const items = (Array.isArray(s.items) ? s.items : []).map(readEntry).filter((q): q is DeviceQueue => q !== null);
  return {
    items: items.slice(0, MAX_RECENT_QUEUES),
    removed: (Array.isArray(s.removed) ? s.removed : []).filter((id): id is string => typeof id === 'string'),
  };
};
