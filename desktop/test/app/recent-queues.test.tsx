import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, renderHook } from '@testing-library/react';
import type { PlayerStore } from '../../src/store/playerContext';
import type { PlaybackStatus } from '../../src/audio/player';
import type { Track } from '../../src/types';
import { makeTrack, testUser } from '../helpers/fixtures';
import { API, http, HttpResponse, server, useMockServer } from '../helpers/server';

/** Recent queues with the real App, player state, storage and sync; only the audio engine is mocked. */
const h = vi.hoisted(() => ({
  status: {
    trackId: null,
    playing: false,
    loading: false,
    positionMs: 0,
    durationMs: 0,
    muxed: false,
    error: null,
    volume: 1,
  } as PlaybackStatus,
  playbackListeners: new Set<(s: PlaybackStatus) => void>(),
  store: { current: null as PlayerStore | null },
}));

vi.mock('../../src/audio/player', () => ({
  setOfflinePlayback: vi.fn(),
  getStatus: () => h.status,
  onPlaybackChange: (fn: (s: PlaybackStatus) => void) => {
    h.playbackListeners.add(fn);
    fn(h.status);
    return () => h.playbackListeners.delete(fn);
  },
  onFailed: () => () => {},
  onEnded: () => () => {},
  playTrackId: vi.fn(async () => {}),
  setNext: vi.fn(),
  onAdvance: () => () => {},
  play: vi.fn(async () => {}),
  pause: vi.fn(),
  toggle: vi.fn(),
  seek: vi.fn(),
  setVolume: vi.fn(),
  getVolume: () => 1,
  toggleMute: vi.fn(),
}));
vi.mock('../../src/storage/downloads', () => ({
  downloads: { init: vi.fn(async () => {}), toTrack: vi.fn() },
  getDownloadsSnapshot: () => ({ ready: true, items: [], byId: new Map() }),
}));
vi.mock('../../src/components/layout/AppShell', async () => {
  const { usePlayerStore } = await import('../../src/store/playerContext');
  return {
    default: function Probe() {
      h.store.current = usePlayerStore();
      return null;
    },
  };
});

import App from '../../src/App';
import * as player from '../../src/audio/player';
import { clearSession, setSession } from '../../src/api/auth';
import { forgetQueue } from '../../src/api/recentQueues';
import { getRecentQueues } from '../../src/storage/recentQueues';
import { getPlaybackPosition, setPlaybackPosition } from '../../src/store/playbackPosition';
import { useToasts, type ToastItem } from '../../src/store/toasts';

const saves: { id: string; body: Record<string, unknown> }[] = [];
const removed: string[] = [];
useMockServer();

const store = () => h.store.current!;
const ids = (tracks: readonly Track[] = store().state.queue) => tracks.map((t) => t.id.slice(3));
const recent = () => getRecentQueues().items;
const songs = (prefix: string, n: number) =>
  Array.from({ length: n }, (_, i) => makeTrack({ id: `yt:${prefix}${i}`, title: `${prefix}${i}` }));
const lastToast = (): ToastItem | undefined => renderHook(() => useToasts()).result.current.at(-1);

/** The engine reports the current song playing at `positionMs`. */
const playTo = (positionMs: number) => {
  const track = store().currentTrack!;
  Object.assign(h.status, { trackId: track.id, playing: true, positionMs, durationMs: track.durationMs });
  act(() => h.playbackListeners.forEach((fn) => fn({ ...h.status })));
};
const hear = () => playTo(42_000);

beforeEach(() => {
  saves.length = 0;
  removed.length = 0;
  Object.assign(h.status, { trackId: null, playing: false, loading: false, positionMs: 0, durationMs: 0 });
  server.use(
    http.get(`${API}/me/settings`, () => HttpResponse.json({})),
    http.get(`${API}/me/player-state`, () => HttpResponse.json({ queue: [], index: 0, updatedAt: 0 })),
    http.put(`${API}/me/player-state`, () => HttpResponse.json({ ok: true })),
    http.post(`${API}/me/sync`, () => HttpResponse.json({ ok: true })),
    http.get(`${API}/ai/status`, () => HttpResponse.json({ enabled: false })),
    http.get(`${API}/tracks/:id/related`, () => HttpResponse.json({ items: [] })),
    http.get(`${API}/me/queues`, () => HttpResponse.json({ items: recent() })),
    http.put(`${API}/me/queues/:id`, async ({ params, request }) => {
      saves.push({ id: String(params.id), body: (await request.json()) as Record<string, unknown> });
      return new HttpResponse(null, { status: 204 });
    }),
    http.delete(`${API}/me/queues/:id`, ({ params }) => {
      removed.push(String(params.id));
      return new HttpResponse(null, { status: 204 });
    }),
  );
  window.history.pushState({}, '', '/home');
  act(() => setSession('acc', 'ref', testUser));
  render(<App />);
});

afterEach(() => {
  cleanup();
  act(() => clearSession());
  vi.clearAllMocks();
});

describe('recent queues in the player', () => {
  it('WEB-RQAPP-001 a queue that was heard is kept when another list starts, on the device and in the account', async () => {
    act(() => store().playTrack(songs('a', 3)[1], songs('a', 3), { kind: 'Search', name: '“a”' }));
    hear();
    act(() => store().playTrack(songs('b', 3)[0], songs('b', 3), { kind: 'Search', name: '“b”' }));
    expect(recent()).toHaveLength(1);
    expect(recent()[0]).toMatchObject({ name: '“a”', position: 1, positionMs: 42_000, trackCount: 3 });
    await vi.waitFor(() => expect(saves).toHaveLength(1));
    expect(saves[0]).toMatchObject({ id: recent()[0].id, body: { name: '“a”', position: 1 } });
    await vi.waitFor(() => expect(recent()[0].sync).toBeUndefined());
  });

  it('WEB-RQAPP-009 a queue is kept at its second when the shown or the engine position is briefly 0', () => {
    const from = (name: string) => ({ kind: 'Search', name });
    act(() => store().playTrack(songs('a', 3)[0], songs('a', 3), from('a')));
    hear();
    // The shown position fell to 0, the engine knows better.
    act(() => setPlaybackPosition(0));
    act(() => store().playTrack(songs('b', 3)[0], songs('b', 3), from('b')));
    expect(recent()[0]).toMatchObject({ name: 'a', positionMs: 42_000 });
    // The engine is loading the song again after a dropped stream: the last shown second counts.
    playTo(33_000);
    Object.assign(h.status, { loading: true, playing: false, positionMs: 0 });
    act(() => h.playbackListeners.forEach((fn) => fn({ ...h.status })));
    act(() => store().playTrack(songs('c', 3)[0], songs('c', 3), from('c')));
    expect(recent()[0]).toMatchObject({ name: 'b', positionMs: 33_000 });
    const undo = lastToast()!.action!.onClick;
    act(() => undo());
    expect(player.playTrackId).toHaveBeenLastCalledWith('yt:b0', true, 33_000);
  });

  it('WEB-RQAPP-010 a reopened queue left again before its song has loaded keeps its second', () => {
    act(() => store().playTrack(songs('a', 3)[1], songs('a', 3)));
    hear();
    act(() => store().playTrack(songs('b', 3)[0], songs('b', 3)));
    playTo(31_000);
    act(() => store().playRecentQueue(recent()[0]));
    Object.assign(h.status, { trackId: 'yt:a1', loading: true, playing: false, positionMs: 0 });
    act(() => h.playbackListeners.forEach((fn) => fn({ ...h.status })));
    expect(getPlaybackPosition()).toBe(42_000);
    act(() => store().playTrack(songs('c', 2)[0], songs('c', 2)));
    expect(recent()[0]).toMatchObject({ positionMs: 42_000, tracks: [{ id: 'yt:a0' }, {}, {}] });
  });

  it('WEB-RQAPP-011 a reopened queue whose song cannot play keeps its second', () => {
    act(() => store().playTrack(songs('a', 3)[1], songs('a', 3)));
    hear();
    act(() => store().playTrack(songs('b', 3)[0], songs('b', 3)));
    playTo(31_000);
    act(() => store().playRecentQueue(recent()[0]));
    // The stream failed: the engine is idle at 0, having played nothing.
    Object.assign(h.status, { trackId: 'yt:a1', loading: false, playing: false, positionMs: 0 });
    act(() => h.playbackListeners.forEach((fn) => fn({ ...h.status })));
    act(() => store().playTrack(songs('c', 2)[0], songs('c', 2)));
    expect(recent()[0]).toMatchObject({ positionMs: 42_000, tracks: [{ id: 'yt:a0' }, {}, {}] });
  });

  it('WEB-RQAPP-012 with no internet, a recent queue with nothing on this device does not replace the song', () => {
    act(() => store().playTrack(songs('a', 3)[1], songs('a', 3)));
    hear();
    act(() => store().playTrack(songs('b', 3)[0], songs('b', 3)));
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => store().playRecentQueue(recent()[0]));
    expect(store().currentTrack?.id).toBe('yt:b0');
    online.mockRestore();
    act(() => store().playRecentQueue(recent()[0]));
    expect(store().currentTrack?.id).toBe('yt:a1');
  });

  it('WEB-RQAPP-002 a queue nobody listened to, and a guest queue, are not kept', () => {
    act(() => store().playTrack(songs('a', 3)[0], songs('a', 3)));
    playTo(5_000);
    act(() => store().playTrack(songs('b', 3)[0], songs('b', 3)));
    expect(recent()).toEqual([]);
    hear();
    act(() => clearSession());
    act(() => store().playTrack(songs('c', 3)[0], songs('c', 3)));
    expect(recent()).toEqual([]);
    expect(localStorage.getItem('sonare_recent_queues')).toBeNull();
  });

  it('WEB-RQAPP-003 a recent queue plays from its song and second, and the replaced one takes its place', () => {
    act(() => store().playTrack(songs('a', 3)[1], songs('a', 3)));
    hear();
    act(() => store().playTrack(songs('b', 3)[0], songs('b', 3)));
    playTo(31_000);
    const first = recent()[0];
    act(() => store().playRecentQueue(first));
    expect(ids()).toEqual(['a0', 'a1', 'a2']);
    expect(store().currentTrack?.id).toBe('yt:a1');
    expect(player.playTrackId).toHaveBeenLastCalledWith('yt:a1', true, 42_000);
    expect(recent()[0]).toMatchObject({ positionMs: 31_000, tracks: [{ id: 'yt:b0' }, {}, {}] });
    // Replaced once more, it updates its own entry.
    playTo(60_000);
    act(() => store().playTrack(songs('c', 2)[0], songs('c', 2)));
    expect(recent().map((q) => q.tracks[0].id)).toEqual(['yt:a0', 'yt:b0']);
    expect(recent()[0]).toMatchObject({ id: first.id, positionMs: 60_000 });
  });

  it('WEB-RQAPP-004 a playlist starts with its 10 songs and gets the others when they load', async () => {
    const list = songs('p', 40);
    server.use(http.get(`${API}/me/playlists/:id/tracks`, () => HttpResponse.json({ items: list, nextCursor: null })));
    const from = { kind: 'Playlist', name: 'Gym', id: 'sonare:gym' };
    act(() => store().playTrack(list[20], list, from));
    hear();
    act(() => store().playTrack(songs('b', 3)[0], songs('b', 3)));
    act(() => store().playRecentQueue(recent()[0]));
    expect(ids()).toEqual(ids(list.slice(20, 30)));
    await vi.waitFor(() => expect(ids()).toEqual(ids(list)));
    expect(store().currentTrack?.id).toBe('yt:p20');
    expect(player.playTrackId).toHaveBeenLastCalledWith('yt:p20', true, 42_000);
  });

  it('WEB-RQAPP-005 a deleted playlist still plays its 10 songs', async () => {
    let asked = false;
    server.use(
      http.get(`${API}/me/playlists/:id/tracks`, () => {
        asked = true;
        return HttpResponse.json({ error: { code: 'NOT_FOUND', message: 'gone' } }, { status: 404 });
      }),
    );
    const list = songs('p', 40);
    act(() => store().playTrack(list[0], list, { kind: 'Playlist', name: 'Gym', id: 'sonare:gone' }));
    hear();
    act(() => store().playTrack(songs('b', 3)[0], songs('b', 3)));
    act(() => store().playRecentQueue(recent()[0]));
    await vi.waitFor(() => expect(asked).toBe(true));
    await act(() => new Promise((r) => setTimeout(r, 30)));
    expect(ids()).toEqual(ids(list.slice(0, 10)));
  });

  it('WEB-RQAPP-006 another song of the same list keeps one queue; Undo brings the old queue back once', () => {
    const list = songs('p', 5);
    const from = { kind: 'Playlist', name: 'Gym', id: 'sonare:gym' };
    act(() => store().playTrack(list[0], list, from));
    hear();
    const { recentId } = store().state;
    act(() => store().playTrack(list[3], list, from));
    expect(recent()).toEqual([]);
    expect(store().state.recentId).toBe(recentId);

    act(() => store().playTrack(songs('b', 3)[0], songs('b', 3)));
    const toast = lastToast()!;
    act(() => toast.action!.onClick());
    expect(store().state.recentId).toBe(recentId);
    expect(recent().map((q) => q.id)).toEqual([recentId]);
  });

  it('WEB-RQAPP-007 a removed queue is gone from the device and the account', async () => {
    act(() => store().playTrack(songs('a', 3)[0], songs('a', 3)));
    hear();
    act(() => store().playTrack(songs('b', 3)[0], songs('b', 3)));
    const { id } = recent()[0];
    act(() => forgetQueue(id));
    expect(recent()).toEqual([]);
    await vi.waitFor(() => expect(removed).toEqual([id]));
  });

  it('WEB-RQAPP-008 signing out deletes the device copy; the list comes back only for the same account', () => {
    act(() => store().playTrack(songs('a', 3)[0], songs('a', 3)));
    hear();
    act(() => store().playTrack(songs('b', 3)[0], songs('b', 3)));
    expect(JSON.parse(localStorage.getItem('sonare_recent_queues')!)).toMatchObject({ userId: testUser.id });
    act(() => clearSession());
    expect(localStorage.getItem('sonare_recent_queues')).toBeNull();
    expect(recent()).toEqual([]);
  });
});
