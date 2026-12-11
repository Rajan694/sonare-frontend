import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, screen } from '@testing-library/react';
import { storage } from '@neutralinojs/lib';
import { resetFs, writeFile } from '../helpers/fakeNeutralino';
import { makeTrack, testUser } from '../helpers/fixtures';
import { makePlayer, renderWithProviders } from '../helpers/render';
import { useMockServer } from '../helpers/server';
import type { CachedStreamEntry } from '../../src/youtube/streamCache';

/**
 * The desktop window downloads every song it streams whole into the stream cache, so Offline
 * Mode can still play those: Home lists them and the queue counts them as playable.
 */
vi.mock('@neutralinojs/lib', async () => (await import('../helpers/fakeNeutralino')).lib);

import Home from '../../src/screens/Home';
import NowPlaying from '../../src/screens/NowPlaying';
import { clearSession, setSession } from '../../src/api/auth';
import { isAvailableOffline } from '../../src/storage/local';
import { streamCache } from '../../src/youtube/streamCache';
import { _reloadSavedStreams, rememberSavedStream, useSavedStreams } from '../../src/storage/savedStreams';

useMockServer();

let saved: CachedStreamEntry[] = [];

/** A whole file of this video in the stream cache, as a finished download leaves it. */
const cacheStream = (videoId: string, itag = 251) => {
  const path = `/home/me/.cache/sonare/yt-stream/${videoId}-${itag}.webm`;
  writeFile(path, new Uint8Array(64));
  saved.push({ videoId, itag, path, size: 64, ext: 'webm', mimeType: 'audio/webm', lastAccessed: saved.length + 1 });
};

/** Start the cache from its stored index, as the window does at launch. */
const loadCache = async () => {
  await storage.setData('sonare_yt_stream_index', JSON.stringify(saved));
  streamCache._reset();
  await act(() => streamCache.load());
};

const alpha = makeTrack({ id: 'yt:aaa', title: 'Alpha', peaks: [0.1, 0.9] });
const beta = makeTrack({ id: 'yt:bbb', title: 'Beta' });
const titles = (tracks: { title: string }[]) => tracks.map((t) => t.title);

beforeEach(() => {
  resetFs();
  saved = [];
  localStorage.clear();
  clearSession();
  streamCache._reset();
  _reloadSavedStreams();
});

describe('songs saved while streaming', () => {
  it('DSK-106 a streamed song is listed while its whole file is in the stream cache, newest first', async () => {
    cacheStream('aaa');
    cacheStream('bbb');
    await loadCache();
    const { result } = renderHook(() => useSavedStreams());
    act(() => {
      rememberSavedStream(alpha);
      rememberSavedStream(beta);
      // Still downloading, or never finished: not playable offline.
      rememberSavedStream(makeTrack({ id: 'yt:ccc', title: 'Gamma' }));
      // A file on this device is listed with the device's songs, not here.
      rememberSavedStream(makeTrack({ id: 'local:1', title: 'Local', source: 'local' }));
      // Playing a song again moves it to the front without listing it twice.
      rememberSavedStream(alpha);
    });
    expect(titles(result.current)).toEqual(['Alpha', 'Beta']);
    // A list row needs no waveform.
    expect(result.current[0].peaks).toBeUndefined();
    expect(isAvailableOffline('yt:aaa')).toBe(true);
    expect(isAvailableOffline('yt:ccc')).toBe(false);

    // The cache dropping the file (to make room, or Clear) drops the song.
    await act(() => streamCache.remove('aaa', 251));
    expect(titles(result.current)).toEqual(['Beta']);
    expect(isAvailableOffline('yt:aaa')).toBe(false);
  });

  it('DSK-107 the list belongs to whoever streamed: another account or a guest sees none, and it survives a restart', async () => {
    cacheStream('aaa');
    await loadCache();
    act(() => setSession('access', 'refresh', testUser));
    act(() => rememberSavedStream(alpha));
    const { result } = renderHook(() => useSavedStreams());
    expect(titles(result.current)).toEqual(['Alpha']);

    act(() => clearSession());
    expect(result.current).toEqual([]);
    act(() => setSession('access', 'refresh', { ...testUser, id: 'u-other' }));
    expect(result.current).toEqual([]);

    // Back as the same user after a restart: read from storage again.
    act(() => setSession('access', 'refresh', testUser));
    act(() => _reloadSavedStreams());
    expect(titles(result.current)).toEqual(['Alpha']);
  });

  it('DSK-108 offline with no songs on the device, Home lists the saved songs and plays them as a list', async () => {
    cacheStream('aaa');
    cacheStream('bbb');
    await loadCache();
    act(() => {
      rememberSavedStream(beta);
      rememberSavedStream(alpha);
    });
    const player = makePlayer();
    const { user } = renderWithProviders(<Home />, { mode: 'offline', player });
    expect(await screen.findByRole('heading', { name: 'Saved while streaming' })).toBeInTheDocument();
    // The "no music on this device" invitation would be wrong: these play.
    expect(screen.queryByText('No music on this device yet')).not.toBeInTheDocument();

    await user.click(screen.getByText('Beta'));
    expect(player.playTrack).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'yt:bbb' }), [
      expect.objectContaining({ id: 'yt:aaa' }),
      expect.objectContaining({ id: 'yt:bbb' }),
    ]);
    await user.click(screen.getByRole('button', { name: 'Play all' }));
    expect(player.playTrack).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'yt:aaa' }), expect.any(Array));
  });

  it('DSK-111 offline, Now Playing labels a song saved whole while streaming', async () => {
    // The waveform rail measures itself; the desktop test setup has no ResizeObserver.
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    cacheStream('aaa');
    await loadCache();
    act(() => rememberSavedStream(alpha));
    const player = makePlayer({ queue: [alpha], index: 0 });
    const offline = renderWithProviders(<NowPlaying />, { mode: 'offline', player, route: '/now-playing' });
    expect(screen.getByText('SAVED WHILE STREAMING')).toBeInTheDocument();
    expect(screen.queryByText('NEEDS INTERNET')).not.toBeInTheDocument();
    offline.unmount();

    // Online it streams like any other song.
    renderWithProviders(<NowPlaying />, { mode: 'online', player, route: '/now-playing' });
    expect(screen.getByText('NEEDS INTERNET')).toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});
