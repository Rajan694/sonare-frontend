import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import * as NetInfo from '@react-native-community/netinfo';
import { AlbumScreen } from '../src/screens/Album';
import { ArtistScreen } from '../src/screens/Artist';
import { api } from '../src/data/api';
import { useAuthStore } from '../src/data/auth';
import { useModeStore } from '../src/store/mode';
import { usePlayerStore } from '../src/store/player';
import { useDownloadsStore } from '../src/store/downloads';
import { useLibraryStore } from '../src/store/library';
import { useLocalMusicStore } from '../src/store/localMusic';
import { useOfflinePlaylistsStore } from '../src/store/offlinePlaylists';
import { alice, makeAlbum, makeArtist, makeTrack, page, route } from '../test-utils';

jest.mock('@react-navigation/native', () => require('../test-utils').navigationMock());

const stub = <K extends keyof typeof api>(name: K, impl: (...args: any[]) => any) =>
  jest.spyOn(api, name).mockImplementation(impl as never);

const deferred = <T,>() => {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
};

beforeEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
  route.params = {};
  useAuthStore.setState({ status: 'signedIn', user: alice } as never);
  useModeStore.setState({ mode: 'online' });
  usePlayerStore.setState({
    currentTrack: null,
    queue: [],
    index: 0,
    isPlaying: false,
    shuffle: false,
    positionMs: 0,
    durationMs: 0,
  });
  useDownloadsStore.setState({ items: {} });
  useLibraryStore.setState({ favouriteIds: {}, playlists: [], playlistsLoaded: true });
  useLocalMusicStore.setState({ songs: [], hidden: [] });
  useOfflinePlaylistsStore.setState({ playlists: [], tracks: {} });
  (NetInfo.useNetInfo as jest.Mock).mockReturnValue({ isConnected: true, isInternetReachable: true });
});

describe('Step 3d — retries refetch everything they show', () => {
  it('MOB-P3-020 Album Retry refetches album info and tracks when either failed', async () => {
    route.params = { id: 'yt:al1' };
    const albumSpy = stub('album', async () => makeAlbum({ id: 'yt:al1', title: 'Alb' }));
    albumSpy.mockRejectedValueOnce(new Error('boom'));
    const tracksSpy = stub('albumTracks', async () => page([makeTrack({ title: 'T1' })]));
    tracksSpy.mockRejectedValueOnce(new Error('boom'));
    const { findByText, getByText } = render(<AlbumScreen />);
    fireEvent.press(await findByText('Try again'));
    await waitFor(() => expect(albumSpy.mock.calls.length).toBeGreaterThan(1));
    await waitFor(() => expect(tracksSpy.mock.calls.length).toBeGreaterThan(1));
    expect(await findByText('T1')).toBeTruthy();
    expect(getByText('Alb')).toBeTruthy();
  });

  it('MOB-P3-021 Artist albums failure is shown with Retry, and Retry refetches everything', async () => {
    route.params = { id: 'yt:a1' };
    const artistSpy = stub('artist', async () => makeArtist({ id: 'yt:a1', name: 'Art' }));
    const topSpy = stub('artistTopTracks', async () => page([makeTrack({ title: 'Top1' })]));
    const albumsSpy = stub('artistAlbums', async () => page([]));
    albumsSpy.mockRejectedValueOnce(new Error('boom'));
    const { findByText, getAllByText } = render(<ArtistScreen />);
    expect(await findByText('Top1')).toBeTruthy();
    // The albums error is visible in the footer even though the tracks loaded.
    await waitFor(() => expect(getAllByText('Try again').length).toBeGreaterThan(0));
    const counts = [artistSpy, topSpy, albumsSpy].map((s) => s.mock.calls.length);
    fireEvent.press(getAllByText('Try again')[0]);
    await waitFor(() => {
      expect(artistSpy.mock.calls.length).toBeGreaterThan(counts[0]);
      expect(topSpy.mock.calls.length).toBeGreaterThan(counts[1]);
      expect(albumsSpy.mock.calls.length).toBeGreaterThan(counts[2]);
    });
  });

  it('MOB-P3-022 Album "Needs internet" badge waits for the album to load', async () => {
    route.params = { id: 'yt:al1' };
    const d = deferred<any>();
    stub('album', () => d.promise);
    stub('albumTracks', async () => page([makeTrack({ title: 'T1' })]));
    const { findByText, queryByText } = render(<AlbumScreen />);
    expect(await findByText('T1')).toBeTruthy();
    // Tracks are here but the album is not: no source badge yet.
    expect(queryByText('Needs internet')).toBeNull();
    expect(queryByText('On this device')).toBeNull();
    await act(async () => {
      d.resolve(makeAlbum({ id: 'yt:al1', title: 'Alb', source: 'server' }));
    });
    expect(await findByText('Needs internet')).toBeTruthy();
  });
});
