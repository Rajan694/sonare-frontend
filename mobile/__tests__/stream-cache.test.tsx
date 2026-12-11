import React from 'react';
import { NativeModules } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SettingsScreen } from '../src/screens/Settings';
import { HomeScreen } from '../src/screens/Home';
import { NowPlayingScreen } from '../src/screens/NowPlaying';
import { useAuthStore } from '../src/data/auth';
import { useModeStore } from '../src/store/mode';
import { usePlayerStore } from '../src/store/player';
import { useDownloadsStore } from '../src/store/downloads';
import { cachedStreamUrl, keyOfCachedStreamUrl, trackIdOfKey, useStreamCacheStore } from '../src/store/streamCache';
import { alice, makeDownload, makeTrack } from '../test-utils';

jest.mock('@react-navigation/native', () => require('../test-utils').navigationMock());

const native = NativeModules.SonarePlayer as {
  streamCacheBytes: jest.Mock;
  clearStreamCache: jest.Mock;
  streamCacheEntries: jest.Mock;
};

beforeEach(() => {
  useAuthStore.setState({ status: 'guest', user: null } as never);
  useModeStore.setState({ mode: 'online' });
});

describe('stream cache', () => {
  it('MOB-CACHE-001 Settings shows how much the stream cache holds and Clear empties it', async () => {
    native.streamCacheBytes.mockResolvedValueOnce(123_400_000);
    native.clearStreamCache.mockResolvedValueOnce(0);
    const { findByText, getByLabelText } = render(<SettingsScreen />);
    expect(await findByText('123.4 MB of 300 MB · songs you played recently')).toBeTruthy();
    fireEvent.press(getByLabelText('Clear stream cache'));
    await waitFor(() => expect(native.clearStreamCache).toHaveBeenCalled());
    expect(await findByText('Empty · songs you played recently')).toBeTruthy();
  });

  it('MOB-CACHE-002 knows which streamed songs the cache holds whole, and the url that plays one from it', async () => {
    native.streamCacheEntries.mockResolvedValueOnce([
      { key: 'yt:whole:251', complete: true },
      { key: 'yt:half:251', complete: false },
      { key: 'yt:whole:high', complete: true },
    ]);
    await useStreamCacheStore.getState().refresh();
    // The first whole copy wins; a half-saved song isn't offered.
    expect(useStreamCacheStore.getState().complete).toEqual({ 'yt:whole': 'yt:whole:251' });
    expect(trackIdOfKey('yt:whole:251')).toBe('yt:whole');
    const url = cachedStreamUrl('yt:whole:251');
    expect(url.startsWith('https://')).toBe(true);
    expect(keyOfCachedStreamUrl(url)).toBe('yt:whole:251');
    expect(keyOfCachedStreamUrl('https://example.com/a')).toBeNull();

    // The cache can't be read: what was known stays.
    native.streamCacheEntries.mockRejectedValueOnce(new Error('E_STREAM_CACHE'));
    await useStreamCacheStore.getState().refresh();
    expect(useStreamCacheStore.getState().complete).toEqual({ 'yt:whole': 'yt:whole:251' });
  });

  it("MOB-CACHE-003 streamed songs are remembered per account, newest first, and another account doesn't see them", () => {
    useAuthStore.setState({ status: 'signedIn', user: alice } as never);
    const first = makeTrack({ title: 'First' });
    const second = makeTrack({ title: 'Second', entryId: 'row-1' });
    useStreamCacheStore.getState().remember(first);
    useStreamCacheStore.getState().remember(second);
    useStreamCacheStore.getState().remember(first);
    expect(useStreamCacheStore.getState().tracks.map((t) => t.title)).toEqual(['First', 'Second']);
    expect(useStreamCacheStore.getState().tracks[1].entryId).toBeUndefined();
    // Files on the phone are never streamed.
    useStreamCacheStore.getState().remember(makeTrack({ title: 'Local', source: 'local' }));
    expect(useStreamCacheStore.getState().tracks).toHaveLength(2);

    useAuthStore.setState({ status: 'signedIn', user: { ...alice, id: 'someone-else' } } as never);
    expect(useStreamCacheStore.getState().tracks).toEqual([]);
    useAuthStore.setState({ status: 'signedIn', user: alice } as never);
    expect(useStreamCacheStore.getState().tracks).toHaveLength(2);
  });

  it('MOB-CACHE-004 offline Home lists streamed songs saved whole under their own heading, and they play', () => {
    useModeStore.setState({ mode: 'offline' });
    useAuthStore.setState({ status: 'guest', user: null } as never);
    const saved = makeTrack({ title: 'Streamed whole' });
    const half = makeTrack({ title: 'Streamed half' });
    const downloaded = makeTrack({ title: 'Downloaded one' });
    useDownloadsStore.setState({ items: { [downloaded.id]: makeDownload(downloaded) } });
    useStreamCacheStore.setState({
      tracks: [saved, half, downloaded],
      complete: { [saved.id]: `${saved.id}:251`, [downloaded.id]: `${downloaded.id}:251` },
    });
    const { getByText, getAllByLabelText, queryByLabelText } = render(<HomeScreen />);
    expect(getByText('Saved while streaming')).toBeTruthy();
    expect(queryByLabelText(`Streamed half by ${half.artist}`)).toBeNull();
    // A downloaded song shows once, with the downloads.
    expect(getAllByLabelText(`Downloaded one by ${downloaded.artist}`)).toHaveLength(1);
    fireEvent.press(getAllByLabelText(`Streamed whole by ${saved.artist}`)[0]);
    expect(usePlayerStore.getState().currentTrack?.id).toBe(saved.id);
    expect(usePlayerStore.getState().queue.map((t) => t.id)).toEqual([saved.id]);
    useDownloadsStore.setState({ items: {} });
    useStreamCacheStore.setState({ tracks: [], complete: {} });
  });

  it('MOB-CACHE-005 offline, Now Playing labels a song the cache holds whole as saved while streaming', () => {
    const song = makeTrack({ title: 'Streamed whole' });
    usePlayerStore.setState({ currentTrack: song, queue: [song], index: 0, positionMs: 0, durationMs: 180_000 });
    useStreamCacheStore.setState({ tracks: [song], complete: { [song.id]: `${song.id}:251` } });
    const { getByText, queryByText } = render(<NowPlayingScreen />);
    // Online it streams like any other song.
    expect(getByText('NEEDS INTERNET')).toBeTruthy();

    act(() => useModeStore.setState({ mode: 'offline' }));
    expect(getByText('SAVED WHILE STREAMING')).toBeTruthy();
    expect(queryByText('NEEDS INTERNET')).toBeNull();

    // Gone from the cache: the label doesn't claim it any more.
    act(() => useStreamCacheStore.setState({ complete: {} }));
    expect(getByText('NEEDS INTERNET')).toBeTruthy();
    useStreamCacheStore.setState({ tracks: [] });
  });
});
