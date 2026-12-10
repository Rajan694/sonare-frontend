import React from 'react';
import { act, fireEvent, render, renderHook, waitFor } from '@testing-library/react-native';
import * as NetInfo from '@react-native-community/netinfo';
import { HomeScreen } from '../src/screens/Home';
import { LibraryScreen } from '../src/screens/Library';
import { PlaylistsScreen } from '../src/screens/Playlists';
import { AlbumScreen } from '../src/screens/Album';
import { ArtistScreen } from '../src/screens/Artist';
import { PlaylistDetailScreen } from '../src/screens/PlaylistDetail';
import { QueueScreen } from '../src/screens/Queue';
import { DownloadsView } from '../src/components/music/DownloadsView';
import { useTrackList } from '../src/hooks/useTrackList';
import { useAsync } from '../src/data/hooks';
import { api } from '../src/data/api';
import { useAuthStore } from '../src/data/auth';
import { useModeStore } from '../src/store/mode';
import { usePlayerStore } from '../src/store/player';
import { useDownloadsStore } from '../src/store/downloads';
import { useLibraryStore } from '../src/store/library';
import { useLocalMusicStore } from '../src/store/localMusic';
import { useOfflinePlaylistsStore } from '../src/store/offlinePlaylists';
import { alice, makeAlbum, makeArtist, makePlaylist, makeTrack, page, route } from '../test-utils';

jest.mock('@react-navigation/native', () => require('../test-utils').navigationMock());

const signIn = () => useAuthStore.setState({ status: 'signedIn', user: alice } as never);

const stub = <K extends keyof typeof api>(name: K, impl: (...args: any[]) => any) =>
  jest.spyOn(api, name).mockImplementation(impl as never);

const RC = 'RefreshControl' as never;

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
  route.params = { id: 'yt:al1' };
  signIn();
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
  useLibraryStore.setState({ favouriteIds: {}, playlists: [], playlistsLoaded: false });
  useLocalMusicStore.setState({ songs: [], hidden: [] });
  useOfflinePlaylistsStore.setState({ playlists: [], tracks: {} });
  (NetInfo.useNetInfo as jest.Mock).mockReturnValue({ isConnected: true, isInternetReachable: true });
  stub('trending', async () => page([]));
  stub('libraryTracks', async () => page([]));
});

describe('Step 3b — loading and pull-to-refresh', () => {
  it('MOB-P3-002 Playlists shows loading (not "No playlists yet") until playlistsLoaded', async () => {
    useLibraryStore.setState({ playlists: [], playlistsLoaded: false });
    jest.spyOn(useLibraryStore.getState(), 'reloadPlaylists').mockResolvedValue();
    const { queryByText } = render(<PlaylistsScreen />);
    expect(queryByText('No playlists yet')).toBeNull();
  });

  it('MOB-P3-003 Playlists pull-to-refresh sets refreshing while reloadPlaylists runs', async () => {
    const d = deferred<void>();
    jest.spyOn(useLibraryStore.getState(), 'reloadPlaylists').mockReturnValue(d.promise);
    stub('savedPlaylists', async () => page([]));
    const { UNSAFE_getByType } = render(<PlaylistsScreen />);
    await act(async () => {
      d.resolve();
    });
    await waitFor(() => expect(UNSAFE_getByType(RC).props.refreshing).toBe(false));
    const d2 = deferred<void>();
    jest.spyOn(useLibraryStore.getState(), 'reloadPlaylists').mockReturnValue(d2.promise);
    const rc = UNSAFE_getByType(RC);
    await act(async () => {
      rc.props.onRefresh();
    });
    expect(UNSAFE_getByType(RC).props.refreshing).toBe(true);
    await act(async () => {
      d2.resolve();
    });
    await waitFor(() => expect(UNSAFE_getByType(RC).props.refreshing).toBe(false));
  });

  const homeRC = (view: ReturnType<typeof render>) =>
    (view.UNSAFE_getByType('ScrollView' as never) as unknown as { props: any }).props.refreshControl;

  it('MOB-P3-004 Home pull-to-refresh spins while queries refetch, then stops', async () => {
    const d = deferred<any>();
    stub('recentlyPlayed', async () => page([]));
    stub('favourites', async () => page([]));
    stub('notPlayedLately', async () => page([]));
    const view = render(<HomeScreen />);
    await waitFor(() => expect(homeRC(view).props.refreshing).toBe(false));
    stub('trending', () => d.promise);
    await act(async () => {
      homeRC(view).props.onRefresh();
    });
    expect(homeRC(view).props.refreshing).toBe(true);
    await act(async () => {
      d.resolve(page([]));
    });
    await waitFor(() => expect(homeRC(view).props.refreshing).toBe(false));
  });

  it('MOB-P3-005 Library Albums pull-to-refresh spins while albums refetch', async () => {
    stub('libraryAlbums', async () => page([makeAlbum({ title: 'Alb1' })]));
    stub('libraryArtists', async () => page([]));
    const { getByText, UNSAFE_getByType } = render(<LibraryScreen />);
    fireEvent.press(getByText('Albums'));
    await waitFor(() => expect(getByText('Alb1')).toBeTruthy());
    const d = deferred<any>();
    stub('libraryAlbums', () => d.promise);
    const rc = UNSAFE_getByType(RC);
    await act(async () => {
      rc.props.onRefresh();
    });
    expect(UNSAFE_getByType(RC).props.refreshing).toBe(true);
    await act(async () => {
      d.resolve(page([makeAlbum({ title: 'Alb1' })]));
    });
    await waitFor(() => expect(UNSAFE_getByType(RC).props.refreshing).toBe(false));
  });

  it('MOB-P3-006 useTrackList onRefresh sets refreshing while the paged query reloads', async () => {
    const track = makeTrack({ title: 'Song A' });
    stub('libraryTracks', async () => page([track]));
    const { result } = renderHook(() => useTrackList({ kind: 'all' }));
    await waitFor(() => expect(result.current.trackLoading).toBe(false));
    expect(result.current.refreshing).toBe(false);
    const d = deferred<any>();
    stub('libraryTracks', () => d.promise);
    await act(async () => {
      result.current.onRefresh();
    });
    expect(result.current.refreshing).toBe(true);
    await act(async () => {
      d.resolve(page([track]));
    });
    await waitFor(() => expect(result.current.refreshing).toBe(false));
  });

  it('MOB-P3-007 Album pull-to-refresh refetches album info and tracks', async () => {
    route.params = { id: 'yt:al1' };
    stub('album', async () => makeAlbum({ id: 'yt:al1', title: 'Alb' }));
    stub('albumTracks', async () => page([makeTrack({ title: 'T1' })]));
    const { findByText, UNSAFE_getByType } = render(<AlbumScreen />);
    expect(await findByText('T1')).toBeTruthy();
    const albumSpy = api.album as jest.Mock;
    const tracksSpy = api.albumTracks as jest.Mock;
    const a0 = albumSpy.mock.calls.length;
    const t0 = tracksSpy.mock.calls.length;
    await act(async () => {
      UNSAFE_getByType(RC).props.onRefresh();
    });
    expect(albumSpy.mock.calls.length).toBeGreaterThan(a0);
    expect(tracksSpy.mock.calls.length).toBeGreaterThan(t0);
  });

  it('MOB-P3-008 Artist pull-to-refresh refetches artist, top tracks and albums', async () => {
    route.params = { id: 'yt:a1' };
    stub('artist', async () => makeArtist({ id: 'yt:a1', name: 'Art' }));
    stub('artistTopTracks', async () => page([makeTrack({ title: 'Top1' })]));
    stub('artistAlbums', async () => page([]));
    const { findByText, UNSAFE_getByType } = render(<ArtistScreen />);
    expect(await findByText('Top1')).toBeTruthy();
    const counts = ['artist', 'artistTopTracks', 'artistAlbums'].map((k) => (api as any)[k].mock.calls.length);
    await act(async () => {
      UNSAFE_getByType(RC).props.onRefresh();
    });
    ['artist', 'artistTopTracks', 'artistAlbums'].forEach((k, i) => {
      expect((api as any)[k].mock.calls.length).toBeGreaterThan(counts[i]);
    });
  });

  it('MOB-P3-009 PlaylistDetail (public) pull-to-refresh refetches playlist and tracks', async () => {
    route.params = { id: 'yt:pl1' };
    stub('playlist', async () => makePlaylist({ id: 'yt:pl1', name: 'Pub' }));
    stub('playlistTracks', async () => page([makeTrack({ title: 'PT1' })]));
    const { findByText, UNSAFE_getByType } = render(<PlaylistDetailScreen />);
    expect(await findByText('PT1')).toBeTruthy();
    const p0 = (api.playlist as jest.Mock).mock.calls.length;
    const t0 = (api.playlistTracks as jest.Mock).mock.calls.length;
    await act(async () => {
      UNSAFE_getByType(RC).props.onRefresh();
    });
    expect((api.playlist as jest.Mock).mock.calls.length).toBeGreaterThan(p0);
    expect((api.playlistTracks as jest.Mock).mock.calls.length).toBeGreaterThan(t0);
  });

  it('MOB-P3-010 Downloads pull-to-refresh re-checks downloaded files', async () => {
    const checkSpy = jest.spyOn(useDownloadsStore.getState(), 'checkFiles').mockResolvedValue();
    const { UNSAFE_getByType } = render(<DownloadsView />);
    const n0 = checkSpy.mock.calls.length;
    const scroll = UNSAFE_getByType('ScrollView' as never) as unknown as { props: any };
    const rc = scroll.props.refreshControl;
    expect(rc).toBeTruthy();
    expect(rc.props.refreshing).toBe(false);
    await act(async () => {
      rc.props.onRefresh();
    });
    expect(checkSpy.mock.calls.length).toBeGreaterThan(n0);
  });

  it('MOB-P3-011 Queue pull-to-refresh re-checks downloaded files', async () => {
    const t1 = makeTrack({ title: 'Q1' });
    const t2 = makeTrack({ title: 'Q2' });
    usePlayerStore.setState({ currentTrack: t1, queue: [t1, t2], index: 0 });
    const checkSpy = jest.spyOn(useDownloadsStore.getState(), 'checkFiles').mockResolvedValue();
    const { UNSAFE_getByType, findByText } = render(<QueueScreen />);
    expect(await findByText('Q2')).toBeTruthy();
    const n0 = checkSpy.mock.calls.length;
    await act(async () => {
      UNSAFE_getByType(RC).props.onRefresh();
    });
    expect(checkSpy.mock.calls.length).toBeGreaterThan(n0);
  });
  it('MOB-P3-012 a refocus refetches quietly; only pull-to-refresh shows the spinner', async () => {
    let focus: () => void = () => {};
    jest.spyOn(require('@react-navigation/native'), 'useFocusEffect').mockImplementation(((cb: () => void) => {
      focus = cb;
    }) as never);
    const fetcher = jest.fn().mockResolvedValue('first');
    const { result } = renderHook(() => useAsync(fetcher, [], { refetchOnFocus: true }));
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => focus()); // the first focus is the mount's own load

    const slow = deferred<string>();
    fetcher.mockReturnValueOnce(slow.promise);
    act(() => focus());
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(result.current.refetching).toBe(false);
    await act(async () => slow.resolve('second'));

    const pulled = deferred<string>();
    fetcher.mockReturnValueOnce(pulled.promise);
    act(() => result.current.refetch());
    expect(result.current.refetching).toBe(true);
    await act(async () => pulled.resolve('third'));
    expect(result.current.refetching).toBe(false);
    expect(result.current.data).toBe('third');
  });
});
