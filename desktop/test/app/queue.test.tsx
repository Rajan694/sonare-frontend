import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, renderHook, waitFor } from '@testing-library/react';
import type { PlayerStore } from '../../src/store/playerContext';
import type { PlaybackStatus } from '../../src/audio/player';
import { makeTrack } from '../helpers/fixtures';

/**
 * The play queue lives in App.tsx. These tests mount the real App with the audio engine
 * mocked and the shell replaced by a probe that hands the live PlayerStore to the test.
 */
const h = vi.hoisted(() => {
  const status: PlaybackStatus = {
    trackId: null,
    playing: false,
    loading: false,
    positionMs: 0,
    durationMs: 0,
    muxed: false,
    error: null,
    volume: 1,
  };
  return {
    status,
    playbackListeners: new Set<(s: PlaybackStatus) => void>(),
    endedListeners: new Set<() => void>(),
    advanceListeners: new Set<(id: string) => void>(),
    failedListeners: new Set<(id: string) => void>(),
    store: { current: null as PlayerStore | null },
  };
});

vi.mock('../../src/audio/player', () => ({
  setOfflinePlayback: vi.fn(),
  getStatus: () => h.status,
  onPlaybackChange: (fn: (s: PlaybackStatus) => void) => {
    h.playbackListeners.add(fn);
    fn(h.status);
    return () => h.playbackListeners.delete(fn);
  },
  onFailed: (fn: (id: string) => void) => {
    h.failedListeners.add(fn);
    return () => h.failedListeners.delete(fn);
  },
  onEnded: (fn: () => void) => {
    h.endedListeners.add(fn);
    return () => h.endedListeners.delete(fn);
  },
  playTrackId: vi.fn(async () => {}),
  setNext: vi.fn(),
  onAdvance: (fn: (id: string) => void) => {
    h.advanceListeners.add(fn);
    return () => h.advanceListeners.delete(fn);
  },
  play: vi.fn(async () => {}),
  toggle: vi.fn(),
  seek: vi.fn(),
  setVolume: vi.fn(),
  toggleMute: vi.fn(),
  getVolume: vi.fn(() => h.status.volume),
}));
vi.mock('../../src/api/plays', () => ({ resetPlay: vi.fn(), maybeRecordPlay: vi.fn() }));
vi.mock('../../src/api/sync', () => ({ setSyncOnline: vi.fn(), startBackgroundSync: vi.fn() }));
vi.mock('../../src/storage/downloads', () => ({ downloads: { init: vi.fn(async () => {}) } }));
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
import * as plays from '../../src/api/plays';
import * as sync from '../../src/api/sync';
import { api } from '../../src/api/api';
import { updateDevicePrefs } from '../../src/storage/devicePrefs';
import { dismissToast, useToasts, type ToastItem } from '../../src/store/toasts';
import { noteResume, reloadResumePoints } from '../../src/storage/resumePoints';

const store = () => h.store.current!;
const ids = () => store().state.queue.map((t) => t.id);
const current = () => store().currentTrack?.id;

/** Report a playback state from the (mocked) audio engine. */
const playback = (patch: Partial<PlaybackStatus>) => {
  Object.assign(h.status, patch);
  act(() => h.playbackListeners.forEach((fn) => fn({ ...h.status })));
};
/** The (mocked) audio engine gives up on the playing song. */
const trackFails = (id = current()!) => {
  act(() => h.failedListeners.forEach((fn) => fn(id)));
};
const trackEnds = () => {
  act(() => h.endedListeners.forEach((fn) => fn()));
};
const run = (fn: () => void) => act(fn);

const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((id) =>
  makeTrack({ id: `yt:${id}`, title: id.toUpperCase(), durationMs: 200_000 }),
);

beforeEach(() => {
  Object.assign(h.status, { trackId: null, playing: false, positionMs: 0, durationMs: 0 });
  h.playbackListeners.clear();
  h.endedListeners.clear();
  h.failedListeners.clear();
  window.history.pushState({}, '', '/home');
  render(<App />);
});

afterEach(() => {
  // Unmounted, so an App from an earlier test can't ask the next test's mocks for similar songs.
  cleanup();
  vi.clearAllMocks();
});

describe('starting playback', () => {
  it('WEB-QUEUE-001 playing a song from a list queues the list and starts that song', () => {
    run(() => store().playTrack(b, [a, b, c]));
    expect(ids()).toEqual(['yt:a', 'yt:b', 'yt:c']);
    expect(current()).toBe('yt:b');
    expect(player.playTrackId).toHaveBeenCalledWith('yt:b', true);
    expect(plays.resetPlay).toHaveBeenCalledWith('yt:b', expect.any(Number));
  });

  it('WEB-QUEUE-002 playing a single song jumps to it if queued, otherwise puts it first', () => {
    run(() => store().playTrack(a, [a, b, c]));
    run(() => store().playTrack(c));
    expect(current()).toBe('yt:c');
    expect(ids()).toEqual(['yt:a', 'yt:b', 'yt:c']);
    run(() => store().playTrack(d));
    expect(ids()).toEqual(['yt:d', 'yt:a', 'yt:b', 'yt:c']);
    expect(current()).toBe('yt:d');
  });

  it('WEB-QUEUE-003 counts a play from the live playback position', () => {
    run(() => store().playTrack(a, [a]));
    playback({ playing: true, positionMs: 31_000, durationMs: 200_000 });
    expect(plays.maybeRecordPlay).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'yt:a' }),
      expect.any(Number),
      31_000,
      200_000,
    );
    // Paused progress does not count.
    vi.mocked(plays.maybeRecordPlay).mockClear();
    playback({ playing: false, positionMs: 32_000 });
    expect(plays.maybeRecordPlay).not.toHaveBeenCalled();
  });

  it('WEB-QUEUE-004 the web app always syncs in Online Mode', () => {
    expect(sync.startBackgroundSync).toHaveBeenCalled();
    expect(sync.setSyncOnline).toHaveBeenCalledWith(true);
  });
});

describe('next, previous and the end of a track', () => {
  beforeEach(() => run(() => store().playTrack(a, [a, b, c])));

  it('WEB-QUEUE-005 next walks forward and stops at the end when repeat is off', () => {
    run(() => store().next());
    run(() => store().next());
    expect(current()).toBe('yt:c');
    run(() => store().next());
    expect(current()).toBe('yt:c');
  });

  it('WEB-QUEUE-006 repeat all wraps from the last song to the first', () => {
    run(() => store().cycleRepeat());
    expect(store().state.repeat).toBe('all');
    run(() => store().playTrack(c));
    run(() => store().next());
    expect(current()).toBe('yt:a');
  });

  it('WEB-QUEUE-007 repeat cycles off → all → one → off', () => {
    const seen: string[] = [];
    for (let i = 0; i < 3; i++) {
      run(() => store().cycleRepeat());
      seen.push(store().state.repeat);
    }
    expect(seen).toEqual(['all', 'one', 'off']);
  });

  it('WEB-QUEUE-008 previous restarts the song after 3 seconds, and goes back before that', () => {
    run(() => store().next());
    playback({ positionMs: 5_000 });
    run(() => store().previous());
    expect(player.seek).toHaveBeenCalledWith(0);
    expect(current()).toBe('yt:b');
    playback({ positionMs: 2_000 });
    run(() => store().previous());
    expect(current()).toBe('yt:a');
    // Already at the start of the queue: nothing earlier to go to.
    playback({ positionMs: 0 });
    run(() => store().previous());
    expect(current()).toBe('yt:a');
  });

  it('WEB-QUEUE-009 skip-to-previous always changes song, however far in', () => {
    run(() => store().next());
    playback({ positionMs: 90_000 });
    run(() => store().skipToPrevious());
    expect(current()).toBe('yt:a');
  });

  it('WEB-QUEUE-010 a finished song advances to the next one', () => {
    trackEnds();
    expect(current()).toBe('yt:b');
    expect(player.playTrackId).toHaveBeenLastCalledWith('yt:b', true);
  });

  it('WEB-QUEUE-011 with repeat one, a finished song plays again from the start', () => {
    run(() => store().cycleRepeat());
    run(() => store().cycleRepeat());
    trackEnds();
    expect(current()).toBe('yt:a');
    expect(player.seek).toHaveBeenCalledWith(0);
    expect(player.play).toHaveBeenCalled();
  });

  it('WEB-QUEUE-012 seeking by fraction clamps to the track and uses the live duration', () => {
    playback({ durationMs: 180_000 });
    run(() => store().seekRatio(0.5));
    run(() => store().seekRatio(1.4));
    run(() => store().seekRatio(-1));
    expect(vi.mocked(player.seek).mock.calls.map((c) => c[0])).toEqual([90_000, 180_000, 0]);
  });
});

describe('shuffle', () => {
  const tracks = Array.from({ length: 8 }, (_, i) => makeTrack({ id: `yt:s${i}` }));

  it('WEB-QUEUE-013 shuffle reorders the queue: the current song first, then every other song once', () => {
    run(() => store().playTrack(tracks[3], tracks));
    run(() => store().toggleShuffle());
    expect(current()).toBe('yt:s3');
    expect(store().state.index).toBe(0);
    expect([...ids()].sort()).toEqual(tracks.map((t) => t.id).sort());
    // The queue order is the play order, so Up next shows what really comes next.
    const order = ids();
    const heard = [current()];
    for (let i = 1; i < tracks.length; i++) {
      run(() => store().next());
      heard.push(current());
    }
    expect(heard).toEqual(order);
  });

  it('WEB-QUEUE-014 turning shuffle off keeps the shuffled order and carries on from the current song', () => {
    run(() => store().playTrack(tracks[0], tracks));
    run(() => store().toggleShuffle());
    run(() => store().next());
    const order = ids();
    run(() => store().toggleShuffle());
    expect(ids()).toEqual(order);
    run(() => store().next());
    expect(current()).toBe(order[2]);
  });

  it('WEB-QUEUE-024 an album or playlist Shuffle button turns shuffle on and starts the list shuffled', () => {
    run(() => store().playShuffled(tracks, { kind: 'Album', name: 'Some album' }));
    expect(store().state.shuffle).toBe(true);
    expect(store().state.index).toBe(0);
    expect([...ids()].sort()).toEqual(tracks.map((t) => t.id).sort());
    expect(store().state.playingFrom).toEqual({ kind: 'Album', name: 'Some album' });
  });

  it('WEB-QUEUE-025 the same song twice in a list plays twice, from the start each time', () => {
    const again = { ...a };
    run(() => store().playTrack(a, [a, b, again]));
    run(() => store().next());
    run(() => store().next());
    expect(store().state.index).toBe(2);
    expect(player.playTrackId).toHaveBeenLastCalledWith('yt:a', true);
    expect(vi.mocked(player.playTrackId).mock.calls.filter(([id]) => id === 'yt:a')).toHaveLength(2);
  });
});

describe('the engine and the next song', () => {
  it('WEB-QUEUE-026 the engine is told what plays next by itself, and that nothing does on repeat one', () => {
    run(() => store().playTrack(a, [a, { ...b, album: 'Second' }, c]));
    expect(player.setNext).toHaveBeenLastCalledWith({ id: 'yt:b', album: 'Second' }, null);
    run(() => store().next());
    run(() => store().next());
    expect(player.setNext).toHaveBeenLastCalledWith(null, null);
    run(() => store().cycleRepeat());
    expect(player.setNext).toHaveBeenLastCalledWith({ id: 'yt:a', album: null }, null);
    run(() => store().cycleRepeat());
    expect(player.setNext).toHaveBeenLastCalledWith(null, null);
  });

  it('WEB-QUEUE-027 when the engine moves on by itself, the queue follows without loading the song again', () => {
    run(() => store().playTrack(a, [a, b, c]));
    vi.mocked(player.playTrackId).mockClear();
    act(() => h.advanceListeners.forEach((fn) => fn('yt:b')));
    expect(store().currentTrack?.id).toBe('yt:b');
    expect(player.playTrackId).not.toHaveBeenCalled();
    expect(plays.resetPlay).toHaveBeenLastCalledWith('yt:b', expect.any(Number));
    // An engine out of step with the queue is put back on what the queue says.
    act(() => h.advanceListeners.forEach((fn) => fn('yt:zzz')));
    expect(store().currentTrack?.id).toBe('yt:b');
    expect(player.playTrackId).toHaveBeenLastCalledWith('yt:b', true);
  });
});

describe('editing the queue', () => {
  beforeEach(() => run(() => store().playTrack(b, [a, b, c])));

  it('WEB-QUEUE-015 play next puts a song right after the current one', () => {
    run(() => store().playNext(d));
    expect(ids()).toEqual(['yt:a', 'yt:b', 'yt:d', 'yt:c']);
    expect(current()).toBe('yt:b');
  });

  it('WEB-QUEUE-016 play next moves a song that is already queued instead of duplicating it; the playing song says Already playing', () => {
    const toasts = renderHook(() => useToasts());
    run(() => store().playNext(a));
    expect(ids()).toEqual(['yt:b', 'yt:a', 'yt:c']);
    expect(current()).toBe('yt:b');
    expect(toasts.result.current.at(-1)).toMatchObject({ title: 'Playing next', description: a.title });
    // The playing song stays where it is, and the toast doesn't claim otherwise.
    run(() => store().playNext(b));
    expect(ids()).toEqual(['yt:b', 'yt:a', 'yt:c']);
    expect(toasts.result.current.at(-1)).toMatchObject({ title: 'Already playing', description: b.title });
  });

  it('WEB-QUEUE-017 add to queue appends new songs and skips ones already there', () => {
    run(() => store().enqueue([c, d, a]));
    expect(ids()).toEqual(['yt:a', 'yt:b', 'yt:c', 'yt:d']);
    expect(current()).toBe('yt:b');
  });

  it('WEB-QUEUE-031 the "Added to queue" toast counts only songs that really went in, and says when none did', () => {
    const toasts = renderHook(() => useToasts());
    const last = () => toasts.result.current.at(-1);
    run(() => store().enqueue([c, d, a]));
    expect(last()).toMatchObject({ title: 'Added to queue', description: d.title });
    run(() => store().enqueue([a, b]));
    expect(last()).toMatchObject({ title: 'Already in queue', description: '2 songs' });
    run(() => store().enqueue([makeTrack({ id: 'yt:e' }), makeTrack({ id: 'yt:f' }), a]));
    expect(last()).toMatchObject({ title: 'Added to queue', description: '2 songs' });
  });

  it('WEB-QUEUE-018 removing a song before the current one keeps the same song playing', () => {
    run(() => store().removeFromQueue(0));
    expect(ids()).toEqual(['yt:b', 'yt:c']);
    expect(current()).toBe('yt:b');
  });

  it('WEB-QUEUE-019 removing the playing song hands over to the one after it', () => {
    run(() => store().removeFromQueue(1));
    expect(ids()).toEqual(['yt:a', 'yt:c']);
    expect(current()).toBe('yt:c');
  });

  it('WEB-QUEUE-020 removing the playing last song falls back to the new last song', () => {
    run(() => store().playTrack(c));
    run(() => store().removeFromQueue(2));
    expect(current()).toBe('yt:b');
  });

  it('WEB-QUEUE-021 reordering keeps the playing song playing and ignores invalid moves', () => {
    run(() => store().moveInQueue(0, 2));
    expect(ids()).toEqual(['yt:b', 'yt:c', 'yt:a']);
    expect(current()).toBe('yt:b');
    run(() => store().moveInQueue(0, 9));
    run(() => store().moveInQueue(-1, 0));
    expect(ids()).toEqual(['yt:b', 'yt:c', 'yt:a']);
  });

  it('WEB-QUEUE-022 clear upcoming keeps everything up to the current song', () => {
    run(() => store().clearUpcoming());
    expect(ids()).toEqual(['yt:a', 'yt:b']);
    expect(current()).toBe('yt:b');
  });

  it('WEB-QUEUE-023 play next on an empty queue makes it the only song', () => {
    run(() => store().removeFromQueue(0));
    run(() => store().removeFromQueue(0));
    run(() => store().removeFromQueue(0));
    expect(ids()).toEqual([]);
    run(() => store().playNext(d));
    expect(ids()).toEqual(['yt:d']);
    expect(current()).toBe('yt:d');
  });
});

describe('when the queue runs out', () => {
  const [e, f] = ['e', 'f'].map((id) => makeTrack({ id: `yt:${id}`, title: id.toUpperCase(), durationMs: 200_000 }));
  const tenTracks = (prefix: string) =>
    Array.from({ length: 10 }, (_, i) => makeTrack({ id: `yt:${prefix}${i}`, title: `${prefix.toUpperCase()} ${i}` }));
  afterEach(() => updateDevicePrefs({ autoplaySimilar: true }));

  it('WEB-QUEUE-028 the last song asks once for similar songs, adds the new ones, and they play next', async () => {
    const freshTen = tenTracks('top');
    const related = vi.spyOn(api, 'getRelatedTracks').mockResolvedValue([a, ...freshTen]);
    run(() => store().playTrack(b, [a, b]));
    await waitFor(() => expect(ids().length).toBe(12));
    expect(related).toHaveBeenCalledTimes(1);
    expect(related).toHaveBeenCalledWith('yt:b');
    expect(ids().slice(2)).toEqual(freshTen.map((t) => t.id));
    trackEnds();
    expect(current()).toBe('yt:top0');
    // Once playback advances, upcoming drops below 10 so it tops up using the last catalog song,
    // and with nothing new there, the songs before it.
    await waitFor(() => expect(related).toHaveBeenCalledTimes(4));
    expect(related.mock.calls.slice(1).map(([id]) => id)).toEqual(['yt:top9', 'yt:top8', 'yt:top7']);
  });

  it('WEB-QUEUE-029 nothing is asked for with Autoplay off, on repeat all (until it is off), or for a song on the device', async () => {
    const freshTen = tenTracks('t');
    const related = vi.spyOn(api, 'getRelatedTracks').mockResolvedValue(freshTen);
    updateDevicePrefs({ autoplaySimilar: false });
    run(() => store().playTrack(c, [c]));
    await act(async () => {});
    expect(related).not.toHaveBeenCalled();

    updateDevicePrefs({ autoplaySimilar: true });
    run(() => store().cycleRepeat());
    expect(store().state.repeat).toBe('all');
    run(() => store().playTrack(d, [d]));
    await act(async () => {});
    expect(related).not.toHaveBeenCalled();

    // Turning repeat off on the last song is the queue running out again.
    run(() => store().cycleRepeat());
    run(() => store().cycleRepeat());
    expect(store().state.repeat).toBe('off');
    await waitFor(() => expect(related).toHaveBeenCalledWith('yt:d'));
    await waitFor(() => expect(ids().length).toBe(11));
    related.mockClear();

    run(() => store().playTrack(makeTrack({ id: 'local:song' }), [makeTrack({ id: 'local:song' })]));
    await act(async () => {});
    expect(related).not.toHaveBeenCalled();
  });

  it('WEB-QUEUE-030 an answer that arrives after another song was picked is dropped', async () => {
    let answer!: (tracks: (typeof a)[]) => void;
    vi.spyOn(api, 'getRelatedTracks').mockReturnValue(new Promise((res) => (answer = res)));
    run(() => store().playTrack(b, [a, b]));
    run(() => store().playTrack(a));
    await act(async () => answer([e, f]));
    expect(ids()).toEqual(['yt:a', 'yt:b']);
  });
});

describe('what the app does by itself, and the way back', () => {
  const katha = makeTrack({ id: 'yt:katha', title: 'Katha', durationMs: 3_600_000 });
  let toasts: { result: { current: ToastItem[] } };
  const lastToast = () => toasts.result.current.at(-1);

  beforeEach(() => {
    localStorage.removeItem('sonare_resume_points');
    reloadResumePoints();
    toasts = renderHook(() => useToasts());
    act(() => toasts.result.current.forEach((t) => dismissToast(t.id)));
  });

  afterEach(() => {
    h.status.volume = 1;
  });

  it('WEB-QUEUE-032 starting another list offers Undo, which brings the old queue back at its song and position', () => {
    run(() => store().playTrack(a, [a, b], { kind: 'Album', name: 'First' }));
    playback({ trackId: 'yt:a', playing: true, positionMs: 42_000, durationMs: 200_000 });
    run(() => store().playTrack(c, [c, d], { kind: 'Album', name: 'Second' }));
    const toast = lastToast()!;
    expect(toast).toMatchObject({ title: 'Playing Second', description: 'Your queue was replaced' });
    expect(toast.action?.label).toBe('Undo');

    run(() => toast.action!.onClick());
    expect(ids()).toEqual(['yt:a', 'yt:b']);
    expect(current()).toBe('yt:a');
    expect(store().state.playingFrom).toEqual({ kind: 'Album', name: 'First' });
    expect(player.playTrackId).toHaveBeenLastCalledWith('yt:a', true, 42_000);
  });

  it('WEB-QUEUE-037 Clear says how many songs went, and Undo puts them back after the playing song', () => {
    run(() => store().playTrack(a, [a, b, c]));
    run(() => store().clearUpcoming());
    expect(ids()).toEqual(['yt:a']);
    const toast = lastToast()!;
    expect(toast).toMatchObject({ title: 'Queue cleared', description: '2 songs removed' });
    // Something queued since stays, after the songs that come back.
    run(() => store().enqueue([d]));
    run(() => toast.action!.onClick());
    expect(ids()).toEqual(['yt:a', 'yt:b', 'yt:c', 'yt:d']);
    expect(current()).toBe('yt:a');

    // Once another song has started, Undo leaves the queue alone.
    run(() => store().clearUpcoming());
    const late = lastToast()!.action!.onClick;
    run(() => store().playTrack(b));
    const now = ids();
    run(() => late());
    expect(ids()).toEqual(now);
  });

  it('WEB-P2-001 removing a queued song offers Undo, which puts it back where it was', () => {
    run(() => store().playTrack(b, [a, b, c]));
    run(() => store().removeFromQueue(2));
    expect(ids()).toEqual(['yt:a', 'yt:b']);
    const toast = lastToast()!;
    expect(toast).toMatchObject({ title: 'Removed from queue', description: c.title });
    expect(toast.action?.label).toBe('Undo');

    run(() => toast.action!.onClick());
    expect(ids()).toEqual(['yt:a', 'yt:b', 'yt:c']);
    expect(current()).toBe('yt:b');

    // Removing the playing song: Undo brings it back, but the one that took over keeps playing.
    run(() => store().removeFromQueue(1));
    expect(ids()).toEqual(['yt:a', 'yt:c']);
    run(() => lastToast()!.action!.onClick());
    expect(ids()).toEqual(['yt:a', 'yt:b', 'yt:c']);
    expect(current()).toBe('yt:c');
  });

  it('WEB-QUEUE-033 no Undo for another song of the same list, and none once another song has started', () => {
    run(() => store().playTrack(a, [a, b, c]));
    run(() => store().playTrack(b, [a, b, c]));
    expect(toasts.result.current.some((t) => t.action)).toBe(false);

    run(() => store().playTrack(d, [d, a]));
    const undo = lastToast()!.action!.onClick;
    run(() => store().next());
    run(() => undo());
    expect(current()).toBe('yt:a');
    expect(ids()).toEqual(['yt:d', 'yt:a']);
  });

  it('WEB-QUEUE-034 a long track played again starts where it was left and says so; Start over goes back to 0:00', () => {
    run(() => store().playTrack(katha, [katha, a]));
    playback({ trackId: 'yt:katha', playing: true, positionMs: 2_052_000, durationMs: 3_600_000 });
    run(() => store().next());
    run(() => store().playTrack(katha, [katha, a]));
    expect(player.playTrackId).toHaveBeenLastCalledWith('yt:katha', true, 2_052_000);
    const toast = lastToast()!;
    expect(toast).toMatchObject({ title: 'Resuming from 34:12', description: 'Where you left off last time' });

    run(() => toast.action!.onClick());
    expect(player.playTrackId).toHaveBeenLastCalledWith('yt:katha', true, 0);
    // Started over: the next play starts from the beginning too.
    run(() => store().next());
    run(() => store().playTrack(katha, [katha, a]));
    expect(player.playTrackId).toHaveBeenLastCalledWith('yt:katha', true);
  });

  it('WEB-QUEUE-035 ordinary songs always start from 0, and a long next song is not prepared for a gapless start', () => {
    run(() => store().playTrack(a, [a, b]));
    playback({ trackId: 'yt:a', playing: true, positionMs: 100_000, durationMs: 200_000 });
    run(() => store().next());
    run(() => store().playTrack(a, [a, b]));
    expect(player.playTrackId).toHaveBeenLastCalledWith('yt:a', true);

    noteResume('yt:katha', 600_000, 3_600_000);
    run(() => store().playTrack(b, [b, katha]));
    expect(vi.mocked(player.setNext).mock.calls.at(-1)?.[0]).toBeNull();
  });

  it('WEB-QUEUE-036 starting playback with Sonare muted says so; Unmute turns it back up; not again for a while', () => {
    playback({ volume: 0 });
    run(() => store().playTrack(a, [a]));
    playback({ trackId: 'yt:a', playing: true });
    const toast = lastToast()!;
    expect(toast).toMatchObject({ title: 'Sonare is muted' });
    run(() => toast.action!.onClick());
    expect(player.toggleMute).toHaveBeenCalledTimes(1);

    act(() => dismissToast(toast.id));
    playback({ playing: false });
    playback({ playing: true });
    expect(toasts.result.current).toHaveLength(0);
  });

  it('WEB-QUEUE-038 a song that fails is skipped by itself, three in a row at most; one that plays resets the count', () => {
    const e = makeTrack({ id: 'yt:e', title: 'E', durationMs: 200_000 });
    const songs = [a, b, c, d, e];
    run(() => store().playTrack(a, songs));

    // a breaks: b plays instead, and a toast says what happened.
    trackFails();
    expect(current()).toBe('yt:b');
    expect(player.playTrackId).toHaveBeenLastCalledWith('yt:b', true);
    expect(lastToast()).toMatchObject({ title: "Couldn't play “A”", icon: 'skip-forward' });

    // A failure the engine reports for a song no longer playing changes nothing.
    trackFails('yt:a');
    expect(current()).toBe('yt:b');

    // Two more in a row (to d)…
    trackFails();
    trackFails();
    expect(current()).toBe('yt:d');
    // …and the fourth stays on its error instead of running down the queue.
    trackFails();
    expect(current()).toBe('yt:d');

    // A song that plays ends the run: two skips, c plays a while, then two more are allowed.
    run(() => store().playTrack(a, songs));
    trackFails();
    trackFails();
    playback({ trackId: 'yt:c', playing: true, positionMs: 3000 });
    trackFails();
    trackFails();
    expect(current()).toBe('yt:e');

    // Nothing after it: the last song stays.
    trackFails();
    expect(current()).toBe('yt:e');
  });

  it('WEB-QUEUE-039 songs that fail before their part-way start is heard still count as failures in a row', () => {
    const e = makeTrack({ id: 'yt:e', title: 'E', durationMs: 200_000 });
    run(() => store().playTrack(a, [a, b, c, d, e]));
    for (let i = 0; i < 4; i++) {
      playback({ trackId: current(), playing: true, positionMs: 42_000, error: 'Playback failed' });
      trackFails();
    }
    expect(current()).toBe('yt:d');
  });

  it('WEB-QUEUE-040 a song that fails before its part-way start is heard is no listen; one that was heard still is', () => {
    run(() => store().playTrack(a, [a, b]));
    playback({ trackId: 'yt:a', playing: true, positionMs: 42_000, error: 'Playback failed' });
    expect(plays.maybeRecordPlay).not.toHaveBeenCalled();

    // Heard, then its download broke off: what had arrived plays on, and counts.
    playback({ trackId: 'yt:a', playing: true, positionMs: 5_000, error: null });
    vi.mocked(plays.maybeRecordPlay).mockClear();
    playback({ trackId: 'yt:a', playing: true, positionMs: 31_000, error: 'Stopped downloading' });
    expect(plays.maybeRecordPlay).toHaveBeenCalledTimes(1);

    // The next song starts over.
    run(() => store().next());
    vi.mocked(plays.maybeRecordPlay).mockClear();
    playback({ trackId: 'yt:b', playing: true, positionMs: 42_000, error: 'Playback failed' });
    expect(plays.maybeRecordPlay).not.toHaveBeenCalled();
  });
});
