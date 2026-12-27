import { describe, expect, it } from 'vitest';
import type { PlayingFrom } from '../../../shared/player/queue';
import {
  addRecentQueue,
  continuesQueue,
  earlierQueues,
  instantName,
  joinRest,
  markSent,
  mergeAccountQueues,
  newRecentId,
  noRecentQueues,
  pickSongs,
  queueSourceKey,
  readRecentQueues,
  removeRecentQueue,
  toRecentQueue,
  type DeviceQueue,
  type PlayedQueue,
} from '../../../shared/player/recentQueues';
import type { Track } from '../../src/types';
import { makeTrack } from '../helpers/fixtures';

const songs = (n: number, prefix = 's', artist = 'Artist'): Track[] =>
  Array.from({ length: n }, (_, i) => makeTrack({ id: `yt:${prefix}${i}`, title: `${prefix}${i}`, artist }));
const ids = (tracks: readonly { id: string }[]) => tracks.map((t) => t.id.slice(3));

const gym: PlayingFrom = { kind: 'Playlist', name: 'Gym', id: 'sonare:gym' };
const search: PlayingFrom = { kind: 'Search', name: '“lofi”' };
const home: PlayingFrom = { kind: 'Home', name: 'Trending', nameKey: 'home:trending' };

const played = (over: Partial<PlayedQueue<Track>> = {}): PlayedQueue<Track> => ({
  queue: songs(3),
  index: 0,
  shuffle: false,
  repeat: 'off',
  positionMs: 42_000,
  playingFrom: search,
  recentId: 'q1',
  ...over,
});
const entry = (id: string, lastPlayedAt: number, over: Partial<DeviceQueue> = {}): DeviceQueue => ({
  ...toRecentQueue(played({ recentId: id, queue: songs(3, `${id}-`) }), lastPlayedAt)!,
  ...over,
});

describe('recent queues: what is kept', () => {
  it('WEB-RQ-001 keeps the current song and the next 9; near the end, the songs before fill the gap', () => {
    expect(pickSongs(songs(30), 12)).toMatchObject({ position: 0 });
    expect(ids(pickSongs(songs(30), 12).tracks)).toEqual(ids(songs(30).slice(12, 22)));
    const late = pickSongs(songs(30), 27);
    expect(ids(late.tracks)).toEqual(ids(songs(30).slice(20)));
    expect(late.tracks[late.position].id).toBe('yt:s27');
    expect(pickSongs(songs(3), 2)).toMatchObject({ position: 2, tracks: { length: 3 } });
  });

  it('WEB-RQ-002 a queue no song of which was heard is not kept; a heard one keeps its place and settings', () => {
    expect(toRecentQueue(played({ recentId: null }), 1)).toBeNull();
    expect(toRecentQueue(played({ queue: [], index: 0 }), 1)).toBeNull();
    expect(toRecentQueue(played({ index: 1, shuffle: true, repeat: 'all' }), 7)).toMatchObject({
      id: 'q1',
      sourceKey: null,
      trackCount: 3,
      position: 1,
      positionMs: 42_000,
      shuffle: true,
      repeat: 'all',
      name: '“lofi”',
      nameState: 'pending',
      lastPlayedAt: 7,
    });
  });

  it('WEB-RQ-018 only a queue with a list to load from counts more songs than it keeps', () => {
    const count = (playingFrom: PlayingFrom | null) =>
      toRecentQueue(played({ queue: songs(28), index: 0, playingFrom }), 1)?.trackCount;
    expect(count({ kind: 'Playlist', name: 'KGF', id: 'sonare:1' })).toBe(28);
    expect(count({ kind: 'Library', name: 'Liked', nameKey: 'library:library.liked' })).toBe(28);
    expect(count({ kind: 'Search', name: '“lofi”' })).toBe(10);
    expect(count({ kind: 'Artist', name: 'Zyra', id: 'yt:zyra' })).toBe(10);
    expect(count(null)).toBe(10);
  });

  it('WEB-RQ-003 a queue played to its end starts from the first song again', () => {
    const queue = songs(12);
    const done = toRecentQueue(played({ queue, index: 11, positionMs: 199_000 }), 1)!;
    expect(done).toMatchObject({ position: 0, positionMs: 0 });
    expect(done.tracks[0].id).toBe('yt:s0');
    // Stopped earlier in the last song, or on repeat: not at its end.
    expect(toRecentQueue(played({ queue, index: 11, positionMs: 90_000 }), 1)).toMatchObject({ position: 9 });
    expect(toRecentQueue(played({ queue, index: 11, positionMs: 199_000, repeat: 'all' }), 1)).toMatchObject({
      positionMs: 199_000,
    });
  });

  it('WEB-RQ-004 lists keep their own name; other queues get the search or their main artists at once', () => {
    const mixed = [...songs(1, 'a', 'Rare'), ...songs(3, 'b', 'Arijit'), ...songs(2, 'c', 'Shreya')];
    expect(instantName(gym, mixed)).toBe('Gym');
    expect(instantName(search, mixed)).toBe('“lofi”');
    expect(instantName(home, mixed)).toBe('Arijit, Shreya');
    expect(instantName(null, mixed)).toBe('Arijit, Shreya');
    expect(instantName(null, [makeTrack({ title: 'Only', artist: '' })])).toBe('Only');
    expect(instantName({ ...gym, name: 'x'.repeat(200) }, mixed)).toHaveLength(80);
    expect(toRecentQueue(played({ playingFrom: gym }), 1)).toMatchObject({ nameState: 'given' });
  });

  it('WEB-RQ-005 a list has one key on every device; online queues have none', () => {
    expect(queueSourceKey(gym)).toBe('playlist:sonare:gym');
    expect(queueSourceKey({ kind: 'Library', name: 'Liked', nameKey: 'library:library.liked' })).toBe(
      'library:library:library.liked',
    );
    expect([queueSourceKey(search), queueSourceKey(home), queueSourceKey(null)]).toEqual([null, null, null]);
    expect(newRecentId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe('recent queues: the same queue again', () => {
  it('WEB-RQ-006 another song of the same list or search carries the queue on; a different one replaces it', () => {
    const list = songs(20);
    expect(continuesQueue({ queue: list, playingFrom: gym }, list, gym)).toBe(true);
    expect(continuesQueue({ queue: list, playingFrom: gym }, list, { ...gym, id: 'sonare:other' })).toBe(false);
    // Autoplay has added to it since.
    expect(continuesQueue({ queue: [...list, ...songs(20, 'auto')], playingFrom: search }, list, search)).toBe(true);
    expect(continuesQueue({ queue: list, playingFrom: search }, songs(20, 'x'), search)).toBe(false);
    expect(continuesQueue({ queue: [], playingFrom: null }, list, null)).toBe(false);
  });

  it('WEB-RQ-007 a list played again updates its entry and moves to the top', () => {
    const first = entry('a', 1, { sourceKey: 'playlist:p' });
    const state = [first, entry('b', 2)].reduce(addRecentQueue, noRecentQueues);
    const next = addRecentQueue(state, entry('c', 3, { sourceKey: 'playlist:p' }));
    expect(next.items.map((q) => q.id)).toEqual(['c', 'b']);
  });

  it('WEB-RQ-008 an online queue sharing 8 of 10 songs replaces the older one and keeps its AI name', () => {
    const old = entry('a', 1, { tracks: songs(10), name: 'Rainy evening', nameState: 'ai' });
    const state = addRecentQueue(noRecentQueues, old);
    const near = entry('b', 2, { tracks: [...songs(8), ...songs(2, 'new')] });
    expect(addRecentQueue(state, near).items).toMatchObject([{ id: 'b', name: 'Rainy evening', nameState: 'ai' }]);
    const far = entry('b', 2, { tracks: [...songs(7), ...songs(3, 'new')] });
    expect(addRecentQueue(state, far).items).toHaveLength(2);
  });

  it('WEB-RQ-009 the 11th queue drops the one played longest ago; an older copy changes nothing', () => {
    let state = noRecentQueues;
    for (let i = 1; i <= 11; i++) state = addRecentQueue(state, entry(`q${i}`, i));
    expect(state.items).toHaveLength(10);
    expect(state.items[0].id).toBe('q11');
    expect(state.items.some((q) => q.id === 'q1')).toBe(false);
    expect(addRecentQueue(state, entry('q11', 5))).toBe(state);
  });

  it('WEB-RQ-010 the queue playing now is left out of the earlier ones, by id or by list', () => {
    const items = [entry('a', 3), entry('b', 2, { sourceKey: 'playlist:sonare:gym' }), entry('c', 1)];
    const shown = earlierQueues(items, { playingFrom: gym, recentId: 'a' });
    expect(shown.map((q) => q.id)).toEqual(['c']);
  });
});

describe('recent queues: account and device', () => {
  it('WEB-RQ-011 the account list replaces the device one, except what is still waiting or removed here', () => {
    const state = {
      items: [entry('new', 9, { sync: 'waiting' }), entry('goneElsewhere', 5), entry('kept', 4)],
      removed: ['removedHere'],
    };
    const merged = mergeAccountQueues(state, [entry('other', 8), entry('kept', 4), entry('removedHere', 3)]);
    expect(merged.items.map((q) => q.id)).toEqual(['new', 'other', 'kept']);
    expect(merged.removed).toEqual(['removedHere']);
  });

  it('WEB-RQ-012 a removal waits for the account, unless the account never took the queue', () => {
    const state = { items: [entry('a', 2), entry('b', 1, { sync: 'refused' as const })], removed: [] };
    expect(removeRecentQueue(state, 'a')).toMatchObject({ items: [{ id: 'b' }], removed: ['a'] });
    expect(removeRecentQueue(state, 'b')).toMatchObject({ items: [{ id: 'a' }], removed: [] });
    expect(removeRecentQueue(state, 'nope')).toBe(state);
  });

  it('WEB-RQ-013 a queue saved again while its upload ran still waits', () => {
    const sent = entry('a', 1, { sync: 'waiting' });
    expect(markSent({ items: [sent], removed: [] }, sent).items[0].sync).toBeUndefined();
    expect(markSent({ items: [{ ...sent, lastPlayedAt: 2 }], removed: [] }, sent).items[0].sync).toBe('waiting');
  });

  it('WEB-RQ-014 the saved list reads back for its own account only, without damaged entries', () => {
    const good = entry('a', 1);
    const raw = JSON.parse(
      JSON.stringify({ userId: 'u1', items: [good, { id: 'x' }, null, { ...good, tracks: [] }], removed: ['r', 5] }),
    );
    expect(readRecentQueues(raw, 'u1')).toMatchObject({ items: [{ id: 'a' }], removed: ['r'] });
    expect(readRecentQueues(raw, 'u2')).toBe(noRecentQueues);
    expect(readRecentQueues(raw, null)).toBe(noRecentQueues);
    expect(readRecentQueues('nonsense', 'u1')).toBe(noRecentQueues);
  });
});

describe('recent queues: the rest of a list', () => {
  const list = songs(30);
  const state = { queue: list.slice(12, 22), index: 1, shuffle: false, repeat: 'off' as const };

  it('WEB-RQ-015 the other songs go around the 10 in the list order, and the same song keeps playing', () => {
    const next = joinRest(state, list);
    expect(ids(next.queue)).toEqual(ids(list));
    expect(next.queue[next.index].id).toBe('yt:s13');
  });

  it('WEB-RQ-016 shuffled, the 10 keep their order and the others follow, each once', () => {
    const next = joinRest({ ...state, shuffle: true }, list);
    expect(ids(next.queue.slice(0, 10))).toEqual(ids(state.queue));
    expect(next.index).toBe(1);
    expect(ids(next.queue).sort()).toEqual(ids(list).sort());
  });

  it('WEB-RQ-017 a list that is gone changes nothing', () => {
    expect(joinRest(state, [])).toEqual(state);
  });
});
