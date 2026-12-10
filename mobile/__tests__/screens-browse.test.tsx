import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { HomeScreen } from '../src/screens/Home';
import { SearchScreen } from '../src/screens/Search';
import { LibraryScreen } from '../src/screens/Library';
import { PlaylistsScreen } from '../src/screens/Playlists';
import { PlaylistDetailScreen } from '../src/screens/PlaylistDetail';
import { AlbumScreen } from '../src/screens/Album';
import { ArtistScreen } from '../src/screens/Artist';
import { api, ApiError } from '../src/data/api';
import { useAuthStore } from '../src/data/auth';
import { useModeStore } from '../src/store/mode';
import { useNetworkStore } from '../src/store/network';
import { usePlayerStore } from '../src/store/player';
import { useDownloadsStore } from '../src/store/downloads';
import { useLibraryStore } from '../src/store/library';
import { useLocalMusicStore } from '../src/store/localMusic';
import { useOfflinePlaylistsStore } from '../src/store/offlinePlaylists';
import { useRecentSearchesStore } from '../src/store/recentSearches';
import { navigationRef } from '../src/data/accountGate';
import { resetAppUpdateForTesting, useAppUpdateStore } from '../src/store/appUpdate';
import * as NetInfo from '@react-native-community/netinfo';
import {
  alice,
  makeAlbum,
  makeArtist,
  makeDownload,
  makePlaylist,
  makeTrack,
  nav,
  page,
  route,
  answerAccountPrompt,
} from '../test-utils';

jest.mock('@react-navigation/native', () => require('../test-utils').navigationMock());

const signIn = () => useAuthStore.setState({ status: 'signedIn', user: alice } as never);
const guest = () => useAuthStore.setState({ status: 'guest', user: null } as never);

/** Stub an api method for this test. */
const stub = <K extends keyof typeof api>(name: K, impl: (...args: any[]) => any) => {
  return jest.spyOn(api, name).mockImplementation(impl as never);
};

beforeEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
  route.params = {};
  useModeStore.setState({ mode: 'online' });
  guest();
  usePlayerStore.setState({
    currentTrack: null,
    queue: [],
    index: 0,
    isPlaying: false,
    positionMs: 0,
    durationMs: 0,
    shuffle: false,
  });
  useDownloadsStore.setState({ items: {} });
  useLibraryStore.setState({ favouriteIds: {}, playlists: [] });
  useLocalMusicStore.setState({ songs: [], hidden: [] });
  useOfflinePlaylistsStore.setState({ playlists: [], tracks: {} });
  useRecentSearchesStore.setState({ searches: [] });
  // Online and reachable unless a test says otherwise.
  (NetInfo.useNetInfo as jest.Mock).mockReturnValue({ isConnected: true, isInternetReachable: true });
  stub('trending', async () => page([]));
  stub('suggestions', async () => []);
});

describe('Home', () => {
  const recent = [makeTrack({ title: 'Recent A' }), makeTrack({ title: 'Recent B' })];

  it('MOB-HOME-001 a signed-in user is welcomed by first name and can pick up their last song', async () => {
    signIn();
    stub('recentlyPlayed', async () =>
      page([recent[0], makeTrack({ id: 'local:x', source: 'local', title: 'Other phone' }), recent[1], recent[0]]),
    );
    stub('favourites', async () => page([]));
    const playTrack = jest.spyOn(usePlayerStore.getState(), 'playTrack');
    const { findByLabelText, getByText, queryByText } = render(<HomeScreen />);
    expect(getByText('Welcome back, Alice')).toBeTruthy();
    fireEvent.press(await findByLabelText('Continue listening to Recent A'));
    // Only this account's server songs, without repeats, make up the queue.
    expect(playTrack).toHaveBeenCalledWith(recent[0], recent, {
      kind: 'Recently played',
      name: 'Jump back in',
      nameKey: 'home:tilesTitle.jumpBackIn',
    });
    expect(queryByText('Other phone')).toBeNull();
  });

  it('MOB-HOME-002 with a song loaded, the continue card pauses and resumes it', async () => {
    signIn();
    const now = makeTrack({ title: 'Now playing' });
    usePlayerStore.setState({
      currentTrack: now,
      isPlaying: true,
      positionMs: 65_000,
      durationMs: 200_000,
    });
    stub('recentlyPlayed', async () => page([]));
    stub('favourites', async () => page([]));
    const { getByLabelText, getByText } = render(<HomeScreen />);
    expect(getByText('1:05')).toBeTruthy();
    fireEvent.press(getByLabelText('Continue listening to Now playing'));
    expect(usePlayerStore.getState().isPlaying).toBe(false);
  });

  it('MOB-HOME-010 a waiting update puts a red dot on the profile button', async () => {
    stub('trending', async () => page([]));
    const { getByLabelText, queryByTestId, getByTestId } = render(<HomeScreen />);
    expect(getByLabelText('Profile and settings')).toBeTruthy();
    expect(queryByTestId('update-dot')).toBeNull();
    try {
      act(() =>
        useAppUpdateStore.setState({
          status: 'available',
          release: {
            id: 'r',
            platform: 'android',
            format: 'apk',
            version: '9.0.0',
            fileName: 'sonare-v9.0.0-android-arm64.apk',
            sizeBytes: 1,
            sha256: null,
            notes: null,
            uploadedAt: '2026-12-07T00:00:00Z',
          },
        }),
      );
      expect(getByLabelText('Profile and settings · Update available')).toBeTruthy();
      expect(getByTestId('update-dot')).toBeTruthy();
    } finally {
      resetAppUpdateForTesting();
    }
  });

  it('MOB-HOME-003 a guest is invited to sign in and no account data is requested', async () => {
    const recentSpy = stub('recentlyPlayed', async () => page([]));
    const favSpy = stub('favourites', async () => page([]));
    const notPlayedSpy = stub('notPlayedLately', async () => page([]));
    const { getByText, queryByText } = render(<HomeScreen />);
    expect(getByText('Welcome to Sonare')).toBeTruthy();
    expect(getByText("You're listening as a guest")).toBeTruthy();
    expect(queryByText("Haven't played in a while")).toBeNull();
    fireEvent.press(getByText('Sign in'));
    expect(nav.navigate).toHaveBeenCalledWith('SignIn', { mode: 'signin' });
    expect(recentSpy).not.toHaveBeenCalled();
    expect(favSpy).not.toHaveBeenCalled();
    expect(notPlayedSpy).not.toHaveBeenCalled();
  });

  it('MOB-HOME-009 online with no connection, Home says so at once and offers Offline Mode', async () => {
    stub('trending', async () => page([]));
    useNetworkStore.setState({ connected: false });
    try {
      const { getByText, queryByText, rerender } = render(<HomeScreen />);
      expect(getByText("You're offline")).toBeTruthy();
      expect(getByText('Songs need internet until you reconnect')).toBeTruthy();
      // Nothing on the phone: no Offline Mode to offer.
      expect(queryByText('Switch to Offline')).toBeNull();
      act(() => useNetworkStore.setState({ connected: true }));
      rerender(<HomeScreen />);
      expect(queryByText("You're offline")).toBeNull();
    } finally {
      useNetworkStore.setState({ connected: true });
    }
  });

  it('MOB-HOME-004 trending plays within the chart; when the music service is down it says so and retries', async () => {
    const chart = [makeTrack({ title: 'Hit One' }), makeTrack({ title: 'Hit Two' })];
    let down = true;
    stub('trending', async () => {
      if (down)
        throw Object.assign(new ApiError('down', 502), {
          code: 'UPSTREAM_UNAVAILABLE',
        });
      return page(chart);
    });
    const { findByText, getByText, findByLabelText } = render(<HomeScreen />);
    expect(await findByText("Sonare's music service isn't responding. Try again in a moment.")).toBeTruthy();
    down = false;
    fireEvent.press(getByText('Try again'));
    fireEvent.press(await findByLabelText('Hit Two by ' + chart[1].artist));
    expect(usePlayerStore.getState().currentTrack?.id).toBe(chart[1].id);
    expect(usePlayerStore.getState().queue.map((t) => t.id)).toEqual(chart.map((t) => t.id));
  });

  it('MOB-HOME-005 choosing Offline asks first; the header opens search, and the profile opens settings', () => {
    const { getByLabelText, queryByLabelText } = render(<HomeScreen />);
    // No separate settings button next to the profile.
    expect(queryByLabelText('Settings')).toBeNull();
    fireEvent.press(getByLabelText('Offline'));
    expect(nav.navigate).toHaveBeenCalledWith('ModeSwitch', {
      targetMode: 'offline',
    });
    expect(useModeStore.getState().mode).toBe('online');
    fireEvent.press(getByLabelText('Search'));
    fireEvent.press(getByLabelText('Profile and settings'));
    expect(nav.navigate).toHaveBeenCalledWith('Search');
    expect(nav.navigate).toHaveBeenCalledWith('Settings');
  });

  it('MOB-HOME-006 offline, it lists the downloaded songs and asks the server for nothing', () => {
    useModeStore.setState({ mode: 'offline' });
    const song = makeTrack({ title: 'Saved song' });
    useDownloadsStore.setState({
      items: {
        [song.id]: makeDownload(song),
        gone: makeDownload(makeTrack({ id: 'gone', title: 'Moved away' }), {
          missing: true,
        }),
        half: makeDownload(makeTrack({ id: 'half', title: 'Half done' }), {
          status: 'downloading',
        }),
      },
    });
    const trending = jest.spyOn(api, 'trending');
    const { getByText, queryByText, getByLabelText } = render(<HomeScreen />);
    expect(getByText("You're offline")).toBeTruthy();
    expect(getByText('1 downloaded song on this phone')).toBeTruthy();
    expect(queryByText('Moved away')).toBeNull();
    expect(queryByText('Half done')).toBeNull();
    fireEvent.press(getByLabelText(`Saved song by ${song.artist}`));
    expect(usePlayerStore.getState().currentTrack?.id).toBe(song.id);
    fireEvent.press(getByLabelText('Music folders'));
    expect(nav.navigate).toHaveBeenCalledWith('Folders');
    expect(trending).not.toHaveBeenCalled();
  });

  it('MOB-HOME-007 shows "Haven\'t played in a while" shelf and plays with the shelf queued', async () => {
    signIn();
    const older1 = makeTrack({ id: 'yt:old1', title: 'Old Song One', artist: 'Artist One', source: 'server' });
    const older2 = makeTrack({ id: 'yt:old2', title: 'Old Song Two', artist: 'Artist Two', source: 'server' });
    const localSong = makeTrack({ id: 'local:xyz', title: 'Local Song', source: 'local' });

    stub('recentlyPlayed', async () => page([]));
    stub('favourites', async () => page([]));
    const notPlayedSpy = stub('notPlayedLately', async () => page([older1, localSong, older2]));

    const playTrack = jest.spyOn(usePlayerStore.getState(), 'playTrack');
    const { findByText, getByText, queryByText, getByLabelText } = render(<HomeScreen />);

    expect(await findByText("Haven't played in a while")).toBeTruthy();
    expect(notPlayedSpy).toHaveBeenCalledWith(20);
    expect(getByText('Old Song One')).toBeTruthy();
    expect(getByText('Old Song Two')).toBeTruthy();
    // Non-server songs are filtered out
    expect(queryByText('Local Song')).toBeNull();

    // Tapping plays with shelf as queue
    fireEvent.press(getByLabelText('Play Old Song One'));
    expect(playTrack).toHaveBeenCalledWith(older1, [older1, older2], {
      kind: 'Home',
      name: "Haven't played in a while",
      nameKey: 'home:notPlayedInAWhile',
    });
  });

  it('MOB-HOME-008 "Haven\'t played in a while" shelf is hidden when empty, guest, offline, or on error', async () => {
    signIn();
    const older = makeTrack({ id: 'yt:old1', title: 'Old Song One', source: 'server' });
    stub('recentlyPlayed', async () => page([]));
    stub('favourites', async () => page([]));

    // 1. Error state -> shelf hidden
    stub('notPlayedLately', async () => {
      throw new Error('API failure');
    });

    const { queryByText, unmount } = render(<HomeScreen />);
    expect(queryByText("Haven't played in a while")).toBeNull();
    unmount();

    // 2. Empty state -> shelf hidden
    stub('notPlayedLately', async () => page([]));
    const emptyRender = render(<HomeScreen />);
    expect(emptyRender.queryByText("Haven't played in a while")).toBeNull();
    emptyRender.unmount();

    // 3. Offline -> shelf hidden, api not called
    const notPlayedSpy = stub('notPlayedLately', async () => page([older]));
    notPlayedSpy.mockClear();
    useModeStore.setState({ mode: 'offline' });
    const offlineRender = render(<HomeScreen />);
    expect(offlineRender.queryByText("Haven't played in a while")).toBeNull();
    expect(notPlayedSpy).not.toHaveBeenCalled();
    offlineRender.unmount();

    // 4. Guest -> shelf hidden, api not called
    useModeStore.setState({ mode: 'online' });
    guest();
    const guestRender = render(<HomeScreen />);
    expect(guestRender.queryByText("Haven't played in a while")).toBeNull();
    expect(notPlayedSpy).not.toHaveBeenCalled();
    guestRender.unmount();
  });
});

describe('Search', () => {
  it('MOB-SEARCH-001 typing searches once the user pauses, and shows a top result and songs', async () => {
    const song = makeTrack({
      title: 'Paranoid Android',
      artist: 'Radiohead',
      album: 'OK Computer',
    });
    const search = stub('search', async () => page([{ ...song, kind: 'track' }]));
    stub('genres', async () => []);
    const { getByLabelText, findByText, getByText, getAllByText } = render(<SearchScreen />);
    // Before typing, the browse categories show.
    expect(getByText('Browse categories')).toBeTruthy();
    fireEvent.changeText(getByLabelText('Search all music'), 'para');
    fireEvent.changeText(getByLabelText('Search all music'), '  paranoid ');
    expect(await findByText('1 result')).toBeTruthy();
    expect(search).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledWith('paranoid', 'all', undefined);
    // Shown as the top result and again in the song list.
    expect(getByText('Top result')).toBeTruthy();
    expect(getAllByText('Radiohead · OK Computer')).toHaveLength(2);
    // Songs only: the other sections are hidden when empty (only their chips remain).
    expect(getAllByText('Albums')).toHaveLength(1);
    expect(getAllByText('Playlists')).toHaveLength(1);
    expect(getAllByText('Artists')).toHaveLength(1);
  });

  it('MOB-SEARCH-002 tapping a song plays it with the other results queued', async () => {
    const a = makeTrack({ title: 'Song A' });
    const b = makeTrack({ title: 'Song B' });
    stub('search', async () =>
      page([
        { ...a, kind: 'track' },
        { ...b, kind: 'track' },
      ]),
    );
    const { getByLabelText, findByLabelText } = render(<SearchScreen />);
    fireEvent.changeText(getByLabelText('Search all music'), 'song');
    fireEvent.press(await findByLabelText(`Song B by ${b.artist}`));
    expect(usePlayerStore.getState().currentTrack?.id).toBe(b.id);
    expect(usePlayerStore.getState().queue.map((t) => t.id)).toEqual([a.id, b.id]);
    // Tapping into a result remembers the search.
    expect(useRecentSearchesStore.getState().searches[0]).toBe('song');
  });

  it('MOB-SEARCH-003 album and artist results open their pages; filters change the search type', async () => {
    const album = makeAlbum({ id: 'yt:okc', title: 'OK Computer' });
    const artist = makeArtist({
      id: 'yt:rh',
      name: 'Radiohead',
      albumCount: 9,
    });
    const search = stub('search', async () =>
      page([
        { ...album, kind: 'album' },
        { ...artist, kind: 'artist' },
      ]),
    );
    const { getByLabelText, findAllByText } = render(<SearchScreen />);
    fireEvent.changeText(getByLabelText('Search all music'), 'radiohead');
    fireEvent.press((await findAllByText('OK Computer'))[0]);
    expect(nav.navigate).toHaveBeenCalledWith('Album', { id: 'yt:okc' });
    fireEvent.press(getByLabelText('Radiohead'));
    expect(nav.navigate).toHaveBeenCalledWith('Artist', { id: 'yt:rh' });
    fireEvent.press(getByLabelText('Albums'));
    await waitFor(() => expect(search).toHaveBeenLastCalledWith('radiohead', 'albums', undefined));
  });

  it('MOB-SEARCH-006 the Genres chip shows the categories, and a category searches for its query', async () => {
    const search = stub('search', async () => page([]));
    stub('genres', async () => [
      { id: 'sufi', name: 'Sufi', query: 'sufi songs' },
      { id: 'qawwali', name: 'Qawwali' },
    ]);
    const { getByLabelText, getByText, findByLabelText } = render(<SearchScreen />);
    fireEvent.changeText(getByLabelText('Search all music'), 'lofi');
    await waitFor(() => expect(search).toHaveBeenLastCalledWith('lofi', 'all', undefined));
    // The server has no genre search: the chip shows categories instead of searching again.
    fireEvent.press(getByText('Genres'));
    expect(getByText('Browse categories')).toBeTruthy();
    fireEvent.press(await findByLabelText('Browse Sufi'));
    expect(getByLabelText('Search all music').props.value).toBe('sufi songs');
    await waitFor(() => expect(search).toHaveBeenLastCalledWith('sufi songs', 'all', undefined));
    expect(search).toHaveBeenCalledTimes(2);
  });

  it('MOB-SEARCH-007 a genre opened from the Library arrives as the search', async () => {
    const search = stub('search', async () => page([]));
    route.params = { q: 'bhojpuri songs' };
    const { getByLabelText } = render(<SearchScreen />);
    await waitFor(() => expect(search).toHaveBeenLastCalledWith('bhojpuri songs', 'all', undefined));
    expect(getByLabelText('Search all music').props.value).toBe('bhojpuri songs');
    expect(nav.setParams).toHaveBeenCalledWith({ q: undefined });
  });

  it('MOB-SEARCH-004 no results says so; a failed search can be retried', async () => {
    let fail = true;
    stub('search', async () => {
      if (fail) throw new Error('Network request failed');
      return page([]);
    });
    const { getByLabelText, findByText, getByText } = render(<SearchScreen />);
    fireEvent.changeText(getByLabelText('Search all music'), 'zzqx');
    expect(await findByText('Try again')).toBeTruthy();
    fail = false;
    fireEvent.press(getByText('Try again'));
    expect(await findByText('No results for "zzqx"')).toBeTruthy();
  });

  it('MOB-SEARCH-008 suggestions show once typing pauses; picking one searches for it', async () => {
    const suggestions = stub('suggestions', async (q: string) => [`${q} songs`, `${q} live`]);
    const search = stub('search', async () => page([]));
    const { getByLabelText, findByLabelText, queryByLabelText } = render(<SearchScreen />);
    fireEvent.changeText(getByLabelText('Search all music'), 'ari');
    fireEvent.changeText(getByLabelText('Search all music'), 'arijit');
    fireEvent.press(await findByLabelText('arijit live'));
    expect(suggestions).toHaveBeenCalledTimes(1);
    expect(suggestions).toHaveBeenCalledWith('arijit');
    expect(getByLabelText('Search all music').props.value).toBe('arijit live');
    expect(queryByLabelText('Search suggestions')).toBeNull();
    await waitFor(() => expect(search).toHaveBeenLastCalledWith('arijit live', 'all', undefined));
  });

  it("MOB-SEARCH-005 offline, the phone's songs are searched and the server is never asked", async () => {
    useModeStore.setState({ mode: 'offline' });
    const song = makeTrack({ title: 'Paranoid Android', artist: 'Radiohead', album: 'OK Computer' });
    useDownloadsStore.setState({ items: { [song.id]: makeDownload(song) } });
    const search = jest.spyOn(api, 'search');
    const { getByLabelText, getByText, findByLabelText } = render(<SearchScreen />);
    expect(getByLabelText('Search music on this device')).toBeTruthy();
    fireEvent.changeText(getByLabelText('Search music on this device'), 'radiohead');
    fireEvent.press(await findByLabelText(`Paranoid Android by Radiohead`));
    // Plays with the matching list as the queue, straight off the phone.
    expect(usePlayerStore.getState().currentTrack?.id).toBe(song.id);
    expect(usePlayerStore.getState().playingFrom).toEqual({ kind: 'Search', name: 'radiohead' });
    await new Promise((r) => setTimeout(r, 400));
    expect(search).not.toHaveBeenCalled();
    expect(api.suggestions).not.toHaveBeenCalled();
    // The block still offers the full catalog.
    expect(getByText('Not on this device')).toBeTruthy();
    fireEvent.press(getByText('Go online'));
    expect(useModeStore.getState().mode).toBe('online');
  });

  it('MOB-SEARCH-009 the Albums and Playlists chips draw a list that opens its page', async () => {
    stub('search', async (_q: string, type?: string) => {
      if (type === 'albums')
        return page([
          { ...makeAlbum({ id: 'yt:okc', title: 'OK Computer', artist: 'Radiohead' }), kind: 'album' },
          { ...makeAlbum({ id: 'yt:kid', title: 'Kid A', artist: 'Radiohead' }), kind: 'album' },
        ]);
      if (type === 'playlists')
        return page([
          { ...makeAlbum({ id: 'yt:pl1', title: 'Chill mix', artist: 'Some Channel' }), kind: 'album' },
          { ...makeAlbum({ id: 'yt:pl2', title: 'Focus', artist: 'Another Channel' }), kind: 'album' },
        ]);
      return page([]);
    });
    const { getByLabelText, findByLabelText, getAllByLabelText, getByText } = render(<SearchScreen />);
    fireEvent.changeText(getByLabelText('Search all music'), 'radiohead');

    fireEvent.press(getByLabelText('Albums'));
    expect(await findByLabelText('Album Kid A by Radiohead')).toBeTruthy();
    expect(getAllByLabelText(/^Album /)).toHaveLength(2);
    fireEvent.press(getByLabelText('Album Kid A by Radiohead'));
    expect(nav.navigate).toHaveBeenCalledWith('Album', { id: 'yt:kid' });

    fireEvent.press(getByLabelText('Playlists'));
    expect(await findByLabelText('Playlist Chill mix')).toBeTruthy();
    expect(getByText('Playlist · Some Channel')).toBeTruthy();
    fireEvent.press(getByLabelText('Playlist Chill mix'));
    expect(nav.navigate).toHaveBeenCalledWith('Playlist', { id: 'yt:pl1' });
  });

  it('MOB-SEARCH-010 the All tab shows a section per kind, each hidden when empty', async () => {
    const track = makeTrack({ title: 'A song' });
    const artist = makeArtist({ name: 'An artist' });
    const album = makeAlbum({ title: 'An album' });
    const playlist = makePlaylist({ name: 'A list' });
    stub('search', async () =>
      page([
        { ...track, kind: 'track' },
        { ...artist, kind: 'artist' },
        { ...album, kind: 'album' },
        { ...playlist, kind: 'playlist' },
      ]),
    );
    const { getByLabelText, getAllByText, findByText } = render(<SearchScreen />);
    fireEvent.changeText(getByLabelText('Search all music'), 'x');
    expect(await findByText('Top result')).toBeTruthy();
    // Each section heading shows along with its chip.
    expect(getAllByText('Songs')).toHaveLength(2);
    expect(getAllByText('Artists')).toHaveLength(2);
    expect(getAllByText('Albums')).toHaveLength(2);
    expect(getAllByText('Playlists')).toHaveLength(2);
  });

  it('MOB-SEARCH-011 offline, the Albums and Artists chips group the matches', async () => {
    useModeStore.setState({ mode: 'offline' });
    const one = makeTrack({
      title: 'Song One',
      artist: 'Artist X',
      artistId: 'yt:x',
      album: 'Album Y',
      albumId: 'alb:y',
    });
    const two = makeTrack({
      title: 'Song Two',
      artist: 'Artist X',
      artistId: 'yt:x',
      album: 'Album Y',
      albumId: 'alb:y',
    });
    const three = makeTrack({
      title: 'Song Three',
      artist: 'Artist Z',
      artistId: 'yt:z',
      album: 'Album W',
      albumId: 'alb:w',
    });
    useDownloadsStore.setState({
      items: { [one.id]: makeDownload(one), [two.id]: makeDownload(two), [three.id]: makeDownload(three) },
    });
    const { getByLabelText, findByLabelText } = render(<SearchScreen />);
    fireEvent.changeText(getByLabelText('Search music on this device'), 'artist');

    fireEvent.press(getByLabelText('Artists'));
    expect(await findByLabelText('Play Artist X')).toBeTruthy();
    expect(getByLabelText('Play Artist Z')).toBeTruthy();
    fireEvent.press(getByLabelText('Play Artist X'));
    expect(usePlayerStore.getState().currentTrack?.id).toBe(one.id);
    expect(usePlayerStore.getState().queue.map((t) => t.id)).toEqual([one.id, two.id]);

    fireEvent.press(getByLabelText('Albums'));
    expect(await findByLabelText('Play album Album Y')).toBeTruthy();
    expect(getByLabelText('Play album Album W')).toBeTruthy();
  });

  it('MOB-SEARCH-012 online with no network, the phone is searched and the server is not', async () => {
    (NetInfo.useNetInfo as jest.Mock).mockReturnValue({ isConnected: false, isInternetReachable: false });
    const song = makeTrack({ title: 'On the phone', artist: 'Local Artist' });
    useDownloadsStore.setState({ items: { [song.id]: makeDownload(song) } });
    const search = jest.spyOn(api, 'search');
    const { getByLabelText, getByText, findByLabelText, queryByText } = render(<SearchScreen />);
    // Online mode with no network says so, rather than OFFLINE beside an "Online" toggle.
    expect(getByText('NO INTERNET')).toBeTruthy();
    expect(queryByText('OFFLINE')).toBeNull();
    fireEvent.changeText(getByLabelText('Search music on this device'), 'on the phone');
    expect(await findByLabelText(`On the phone by Local Artist`)).toBeTruthy();
    expect(search).not.toHaveBeenCalled();
  });

  it('MOB-SEARCH-013 recent searches fill and search, × removes one, Clear empties the list', async () => {
    const search = stub('search', async () => page([]));
    useRecentSearchesStore.setState({ searches: ['radiohead', 'kendrick'] });
    const { getByLabelText, getByText, queryByLabelText } = render(<SearchScreen />);
    expect(getByText('Recent searches')).toBeTruthy();
    // Tapping one fills the field, searches, and moves it to the front.
    fireEvent.press(getByLabelText('Search for kendrick'));
    expect(getByLabelText('Search all music').props.value).toBe('kendrick');
    await waitFor(() => expect(search).toHaveBeenLastCalledWith('kendrick', 'all', undefined));
    expect(useRecentSearchesStore.getState().searches).toEqual(['kendrick', 'radiohead']);
    // Submitting a new query remembers it, trimmed.
    fireEvent.changeText(getByLabelText('Search all music'), '  new query  ');
    fireEvent(getByLabelText('Search all music'), 'submitEditing');
    expect(useRecentSearchesStore.getState().searches).toEqual(['new query', 'kendrick', 'radiohead']);
    // Clearing the field shows the list again once the debounce settles; × drops one.
    fireEvent.changeText(getByLabelText('Search all music'), '');
    await waitFor(() => expect(getByLabelText('Search for radiohead')).toBeTruthy());
    fireEvent.press(getByLabelText('Remove radiohead'));
    expect(useRecentSearchesStore.getState().searches).toEqual(['new query', 'kendrick']);
    fireEvent.press(getByLabelText('Clear recent searches'));
    expect(useRecentSearchesStore.getState().searches).toEqual([]);
    expect(queryByLabelText('Search for kendrick')).toBeNull();
  });

  it('MOB-SEARCH-014 pasting a YouTube song link shows one song row, plays on tap, and skips normal search', async () => {
    const song = makeTrack({ id: 'yt:dQw4w9WgXcQ', title: 'Never Gonna Give You Up', artist: 'Rick Astley' });
    const trackSpy = stub('track', async () => song);
    const searchSpy = stub('search', async () => page([]));

    const { getByLabelText, findByText, queryByText } = render(<SearchScreen />);
    fireEvent.changeText(getByLabelText('Search all music'), 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');

    expect(await findByText('Never Gonna Give You Up')).toBeTruthy();
    expect(queryByText('Songs')).toBeNull();
    expect(queryByText('Playlists')).toBeNull();
    expect(trackSpy).toHaveBeenCalledWith('yt:dQw4w9WgXcQ');
    expect(searchSpy).not.toHaveBeenCalled();

    fireEvent.press(getByLabelText('Never Gonna Give You Up by Rick Astley'));
    expect(usePlayerStore.getState().currentTrack?.id).toBe('yt:dQw4w9WgXcQ');
  });

  it('MOB-SEARCH-015 pasting a YouTube playlist link shows owner and song count and navigates to Playlist', async () => {
    const pl = {
      ...makePlaylist({ id: 'yt:PL12345', name: 'Chill Vibes', trackCount: 42 }),
      owner: 'Lofi Girl',
    };
    const playlistSpy = stub('playlist', async () => pl as any);
    const searchSpy = stub('search', async () => page([]));

    const { getByLabelText, getByText, findByText, queryByText } = render(<SearchScreen />);
    fireEvent.changeText(getByLabelText('Search all music'), 'https://www.youtube.com/playlist?list=PL12345');

    expect(await findByText('Chill Vibes')).toBeTruthy();
    expect(getByText('Lofi Girl · 42 songs')).toBeTruthy();
    expect(queryByText('Playlists')).toBeNull();
    expect(playlistSpy).toHaveBeenCalledWith('yt:PL12345');
    expect(searchSpy).not.toHaveBeenCalled();

    fireEvent.press(getByLabelText('Playlist Chill Vibes'));
    expect(nav.navigate).toHaveBeenCalledWith('Playlist', { id: 'yt:PL12345' });
  });

  it('MOB-SEARCH-016 pasting an invalid YouTube link shows error; plain text still searches', async () => {
    const trackSpy = stub('track', async () => {
      throw new Error('Not found');
    });
    const searchSpy = stub('search', async () => page([]));

    const { getByLabelText, findByText } = render(<SearchScreen />);
    fireEvent.changeText(getByLabelText('Search all music'), 'https://www.youtube.com/watch?v=unknown1234');

    expect(await findByText("Couldn't open this link")).toBeTruthy();
    expect(trackSpy).toHaveBeenCalledWith('yt:unknown1234');
    expect(searchSpy).not.toHaveBeenCalled();

    // Plain text resumes normal search
    fireEvent.changeText(getByLabelText('Search all music'), 'daft punk');
    await waitFor(() => expect(searchSpy).toHaveBeenCalledWith('daft punk', 'all', undefined));
  });

  it('MOB-SEARCH-017 offline, the Playlists chip filters library playlists and opens playlist detail on press', async () => {
    useModeStore.setState({ mode: 'offline' });
    const pl1 = makePlaylist({ id: 'sonare:p1', name: 'Roadtrip Rock' });
    const pl2 = makePlaylist({ id: 'sonare:p2', name: 'Chill Beats' });
    useOfflinePlaylistsStore.setState({ playlists: [pl1, pl2] });

    const { getByLabelText, findByLabelText, queryByLabelText } = render(<SearchScreen />);
    fireEvent.changeText(getByLabelText('Search music on this device'), 'road');

    fireEvent.press(getByLabelText('Playlists'));
    expect(await findByLabelText('Playlist Roadtrip Rock')).toBeTruthy();
    expect(queryByLabelText('Playlist Chill Beats')).toBeNull();

    fireEvent.press(getByLabelText('Playlist Roadtrip Rock'));
    expect(nav.navigate).toHaveBeenCalledWith('Playlist', { id: 'sonare:p1' });
  });

  it('MOB-SEARCH-018 offline, the Folders chip filters local folders and opens TrackList folder view on press', async () => {
    useModeStore.setState({ mode: 'offline' });
    useLocalMusicStore.setState({
      songs: [
        {
          mediaId: '1',
          uri: 'content://1',
          title: 'Track A',
          artist: 'Artist',
          album: null,
          durationMs: 120000,
          folder: 'Downloads',
          fileName: 'a.mp3',
          size: 1000,
          modifiedAt: 1,
        },
        {
          mediaId: '2',
          uri: 'content://2',
          title: 'Track B',
          artist: 'Artist',
          album: null,
          durationMs: 120000,
          folder: 'Podcasts',
          fileName: 'b.mp3',
          size: 1000,
          modifiedAt: 1,
        },
      ],
    });

    const { getByLabelText, findByLabelText, queryByLabelText } = render(<SearchScreen />);
    fireEvent.changeText(getByLabelText('Search music on this device'), 'down');

    fireEvent.press(getByLabelText('Folders'));
    expect(await findByLabelText('Folder Downloads')).toBeTruthy();
    expect(queryByLabelText('Folder Podcasts')).toBeNull();

    fireEvent.press(getByLabelText('Folder Downloads'));
    expect(nav.navigate).toHaveBeenCalledWith('TrackList', {
      kind: 'folder',
      title: 'Downloads',
      folder: 'Downloads',
    });
  });
});

describe('Library', () => {
  const mine = [
    makeTrack({ title: 'Mine 1' }),
    makeTrack({ title: 'Mine 2' }),
    makeTrack({ id: 'local:z', title: 'Phone file', source: 'local' }),
  ];

  it('MOB-LIB-S-001 a guest is invited to create an account instead of seeing a library', () => {
    const lib = jest.spyOn(api, 'libraryTracks');
    const { getByText } = render(<LibraryScreen />);
    expect(getByText('Your library lives in your account')).toBeTruthy();
    fireEvent.press(getByText('Create account'));
    expect(nav.navigate).toHaveBeenCalledWith('SignIn', { mode: 'signup' });
    expect(lib).not.toHaveBeenCalled();
  });

  it('MOB-LIB-S-002 lists the saved server songs; Play all plays them in order', async () => {
    signIn();
    stub('libraryTracks', async () => page(mine, 2));
    const { findByText, getByText, queryByText } = render(<LibraryScreen />);
    expect(await findByText('2 songs')).toBeTruthy();
    expect(queryByText('Phone file')).toBeNull();
    fireEvent.press(getByText('Play all'));
    expect(usePlayerStore.getState().currentTrack?.id).toBe(mine[0].id);
    expect(usePlayerStore.getState().queue.map((t) => t.id)).toEqual([mine[0].id, mine[1].id]);
  });

  it('MOB-LIB-S-003 the sort chip opens a sheet of orders; picking one refetches', async () => {
    signIn();
    const lib = stub('libraryTracks', async () => page(mine));
    const { findByLabelText, getByLabelText } = render(<LibraryScreen />);
    fireEvent.press(await findByLabelText('Sort: Recently added'));
    fireEvent.press(await findByLabelText('Most played'));
    fireEvent.press(await findByLabelText('Sort: Most played'));
    expect(getByLabelText('Most played').props.accessibilityState).toEqual({ selected: true });
    fireEvent.press(getByLabelText('Title'));
    expect(await findByLabelText('Sort: Title')).toBeTruthy();
    // Each sort change sends the new sort value in the object param.
    await waitFor(() =>
      expect(lib.mock.calls.map((c) => (c[0] as any).sort)).toEqual(['addedAt', 'playCount', 'title']),
    );
  });

  it('MOB-LIB-S-004 "only on this phone" keeps just the downloaded songs', async () => {
    signIn();
    stub('libraryTracks', async () => page(mine));
    useDownloadsStore.setState({
      items: { [mine[1].id]: makeDownload(mine[1]) },
    });
    const { findByLabelText, getByLabelText, queryByLabelText } = render(<LibraryScreen />);
    await findByLabelText(`Mine 1 by ${mine[0].artist}`);
    fireEvent.press(getByLabelText('Show only songs on this phone'));
    expect(queryByLabelText(`Mine 1 by ${mine[0].artist}`)).toBeNull();
    expect(getByLabelText(`Mine 2 by ${mine[1].artist}`)).toBeTruthy();
    fireEvent.press(getByLabelText('Show all songs'));
    expect(getByLabelText(`Mine 1 by ${mine[0].artist}`)).toBeTruthy();
  });

  it('MOB-LIB-S-005 there is no Folders tab (Settings has music folders); Downloads tab switches to downloads view', async () => {
    signIn();
    stub('libraryTracks', async () => page([]));
    const { queryByText, getByText } = render(<LibraryScreen />);
    expect(queryByText('Folders')).toBeNull();
    expect(queryByText(/^Saving to /)).toBeNull();
    fireEvent.press(getByText('Downloads'));
    // The downloads list itself shows in the tab: its header says where songs are saved.
    expect(getByText(/^Saving to /)).toBeTruthy();
  });
});

describe('Playlists', () => {
  it('MOB-PLS-001 a guest is asked to sign up before creating a playlist', () => {
    const navigate = jest.spyOn(navigationRef, 'navigate').mockImplementation(() => {});
    jest.spyOn(navigationRef, 'isReady').mockReturnValue(true);
    const { getByText, getByLabelText } = render(<PlaylistsScreen />);
    expect(getByText('Make playlists with an account')).toBeTruthy();
    fireEvent.press(getByLabelText('New playlist'));
    answerAccountPrompt();
    expect(navigate).toHaveBeenCalledWith('SignIn', {
      reason: 'Create a free account to make playlists.',
    });
  });

  it("MOB-PLS-002 lists the user's playlists with their kind; tapping one opens it", async () => {
    signIn();
    const gym = makePlaylist({ id: 'sonare:gym', name: 'Gym', kind: 'synced' });
    jest.spyOn(useLibraryStore.getState(), 'reloadPlaylists').mockImplementation(async () => {
      useLibraryStore.setState({
        playlists: [gym, makePlaylist({ name: 'Chart', kind: 'online' })],
      });
    });
    const { findByLabelText, getByText } = render(<PlaylistsScreen />);
    fireEvent.press(await findByLabelText('Gym'));
    expect(nav.navigate).toHaveBeenCalledWith('Playlist', { id: 'sonare:gym' });
    expect(getByText('Synced')).toBeTruthy();
    expect(getByText('Online')).toBeTruthy();
  });

  it('MOB-PLS-003 creating a playlist names it and opens it', async () => {
    signIn();
    jest.spyOn(useLibraryStore.getState(), 'reloadPlaylists').mockResolvedValue();
    const create = jest
      .spyOn(useLibraryStore.getState(), 'createPlaylist')
      .mockResolvedValue(makePlaylist({ id: 'sonare:new' }));
    const { getByLabelText, findByLabelText } = render(<PlaylistsScreen />);
    fireEvent.press(getByLabelText('New playlist'));
    fireEvent.changeText(await findByLabelText('Playlist name'), '  Road trip ');
    await act(async () => {
      fireEvent(getByLabelText('Playlist name'), 'submitEditing', {
        nativeEvent: { text: '  Road trip ' },
      });
    });
    expect(create).toHaveBeenCalledWith('Road trip');
    expect(nav.navigate).toHaveBeenCalledWith('Playlist', { id: 'sonare:new' });
  });

  it('MOB-PLS-007 a failed create is said in the sheet, which keeps the name; the page is left alone', async () => {
    signIn();
    const gym = makePlaylist({ id: 'sonare:gym', name: 'Gym' });
    useLibraryStore.setState({ playlists: [gym] });
    jest.spyOn(useLibraryStore.getState(), 'reloadPlaylists').mockResolvedValue();
    jest
      .spyOn(useLibraryStore.getState(), 'createPlaylist')
      .mockRejectedValue(new Error('Name must be at most 100 characters'));
    const { getByLabelText, findByLabelText, findByText, getByText } = render(<PlaylistsScreen />);
    fireEvent.press(getByLabelText('New playlist'));
    fireEvent.changeText(await findByLabelText('Playlist name'), 'Road trip');
    await act(async () => {
      fireEvent(getByLabelText('Playlist name'), 'submitEditing', { nativeEvent: { text: 'Road trip' } });
    });
    expect(await findByText('Name must be at most 100 characters')).toBeTruthy();
    expect(getByLabelText('Playlist name').props.value).toBe('Road trip');
    expect(getByText('Gym')).toBeTruthy();
    expect(nav.navigate).not.toHaveBeenCalledWith('Playlist', expect.anything());
  });

  it("MOB-PLS-004 deleting from a playlist's options asks first", async () => {
    signIn();
    const gym = makePlaylist({ id: 'sonare:gym', name: 'Gym' });
    useLibraryStore.setState({ playlists: [gym] });
    jest.spyOn(useLibraryStore.getState(), 'reloadPlaylists').mockResolvedValue();
    const del = jest.spyOn(useLibraryStore.getState(), 'deletePlaylist').mockResolvedValue();
    const alert = jest.spyOn(Alert, 'alert');
    const { getByLabelText, findByLabelText } = render(<PlaylistsScreen />);
    fireEvent.press(getByLabelText('Options for Gym'));
    fireEvent.press(await findByLabelText('Delete playlist'));
    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(
        'Delete playlist?',
        '"Gym" will be removed from all your devices.',
        expect.any(Array),
        expect.anything(),
      ),
    );
    expect(del).not.toHaveBeenCalled();
    const buttons = alert.mock.calls[0][2] as {
      text: string;
      onPress?: () => void;
    }[];
    await act(async () => buttons.find((b) => b.text === 'Delete')!.onPress!());
    expect(del).toHaveBeenCalledWith('sonare:gym');
  });

  it('MOB-PLS-005 offline, a playlist this phone never saved is not listed', () => {
    useModeStore.setState({ mode: 'offline' });
    signIn();
    useLibraryStore.setState({ playlists: [makePlaylist({ name: 'Gym' })] });
    const { getByText, queryByLabelText } = render(<PlaylistsScreen />);
    expect(getByText('No playlists on this phone. Go online to load your playlists.')).toBeTruthy();
    expect(queryByLabelText('Gym')).toBeNull();
  });

  it('MOB-PLS-006 renders "Saved from YouTube" section and navigates to playlist on press', async () => {
    signIn();
    const myPl = makePlaylist({ id: 'sonare:mine', name: 'My Own Playlist', kind: 'online' });
    useLibraryStore.setState({ playlists: [myPl] });
    jest.spyOn(useLibraryStore.getState(), 'reloadPlaylists').mockResolvedValue();

    const savedYt = {
      id: 'yt:PLxyz123',
      name: 'Ambient Chill',
      owner: 'Chill Channel',
      trackCount: 42,
      addedAt: Date.now(),
    };
    const savedSpy = stub('savedPlaylists', async () => page([savedYt]));

    const { findByText, getByText, getByLabelText } = render(<PlaylistsScreen />);
    expect(await findByText('Saved from YouTube')).toBeTruthy();
    expect(savedSpy).toHaveBeenCalled();
    expect(getByText('Ambient Chill')).toBeTruthy();
    expect(getByText('Chill Channel · 42 songs')).toBeTruthy();

    fireEvent.press(getByLabelText('Ambient Chill'));
    expect(nav.navigate).toHaveBeenCalledWith('Playlist', { id: 'yt:PLxyz123' });
  });
});

describe('Playlist, album and artist pages', () => {
  const songs = [makeTrack({ title: 'One', durationMs: 120_000 }), makeTrack({ title: 'Two', durationMs: 180_000 })];

  it("MOB-PL-001 the user's own playlist shows its length and plays from the start", async () => {
    signIn();
    route.params = { id: 'sonare:gym' };
    stub('myPlaylist', async () => makePlaylist({ id: 'sonare:gym', name: 'Gym', trackCount: 2 }));
    stub('myPlaylistTracks', async () => page(songs));
    const { findByText, getByText, getByLabelText } = render(<PlaylistDetailScreen />);
    expect(await findByText('Gym')).toBeTruthy();
    expect(getByText('Made by you')).toBeTruthy();
    expect(getByText(/2 songs · 5 min/)).toBeTruthy();
    fireEvent.press(getByLabelText('Play playlist'));
    expect(usePlayerStore.getState().currentTrack?.id).toBe(songs[0].id);
    // Playing now: the same button pauses.
    usePlayerStore.setState({ isPlaying: true });
    fireEvent.press(getByLabelText('Play playlist'));
    expect(usePlayerStore.getState().isPlaying).toBe(false);
  });

  it('MOB-PL-002 a public playlist has no owner options', async () => {
    route.params = { id: 'yt:PL1' };
    stub('playlist', async () => makePlaylist({ id: 'yt:PL1', name: 'Hits', kind: 'online' }));
    stub('playlistTracks', async () => page(songs));
    const { findByText, queryByLabelText, getByText } = render(<PlaylistDetailScreen />);
    expect(await findByText('Hits')).toBeTruthy();
    expect(getByText('Online playlist')).toBeTruthy();
    expect(queryByLabelText('Playlist options')).toBeNull();
  });

  it('MOB-PL-003 deleting the playlist from its options leaves the page once it is gone', async () => {
    signIn();
    route.params = { id: 'sonare:gym' };
    stub('myPlaylist', async () => makePlaylist({ id: 'sonare:gym', name: 'Gym' }));
    stub('myPlaylistTracks', async () => page([]));
    jest.spyOn(useLibraryStore.getState(), 'deletePlaylist').mockResolvedValue();
    const alert = jest.spyOn(Alert, 'alert');
    const { findByLabelText, getByLabelText, findByText } = render(<PlaylistDetailScreen />);
    expect(await findByText(/This playlist is empty/)).toBeTruthy();
    fireEvent.press(await findByLabelText('Playlist options'));
    fireEvent.press(getByLabelText('Delete playlist'));
    await waitFor(() => expect(alert).toHaveBeenCalled());
    const buttons = alert.mock.calls[0][2] as {
      text: string;
      onPress?: () => void;
    }[];
    await act(async () => buttons.find((b) => b.text === 'Delete')!.onPress!());
    await waitFor(() => expect(nav.goBack).toHaveBeenCalled());
  });

  it('MOB-PL-004 the favourite button on a playlist saves it using saved-playlists state', async () => {
    signIn();
    route.params = { id: 'yt:PL1' };
    stub('playlist', async () => makePlaylist({ id: 'yt:PL1', name: 'Hits', kind: 'online' }));
    stub('playlistTracks', async () => page(songs));
    const savedSpy = stub('savedPlaylists', async () => page([]));
    const albumsSpy = stub('libraryAlbums', async () => page([]));
    const setAlbumFavSpy = stub('setAlbumFavourite', async () => ({ ok: true }));

    const { findByLabelText } = render(<PlaylistDetailScreen />);
    fireEvent.press(await findByLabelText('Favourite playlist'));

    // Reads savedPlaylists() for playlist ids (not libraryAlbums)
    expect(savedSpy).toHaveBeenCalled();
    expect(albumsSpy).not.toHaveBeenCalled();

    // Saves like an album with playlist metadata
    await waitFor(() =>
      expect(setAlbumFavSpy).toHaveBeenCalledWith(
        'yt:PL1',
        true,
        expect.objectContaining({ title: expect.any(String) }),
      ),
    );
  });

  it('MOB-PL-005 your own playlist has no favourite button', async () => {
    signIn();
    route.params = { id: 'sonare:mine' };
    stub('myPlaylist', async () => makePlaylist({ id: 'sonare:mine', name: 'Mine', kind: 'synced' }));
    stub('myPlaylistTracks', async () => page(songs));
    const { findByText, queryByLabelText } = render(<PlaylistDetailScreen />);
    expect(await findByText('Mine')).toBeTruthy();
    expect(queryByLabelText('Favourite playlist')).toBeNull();
  });

  it('MOB-PL-006 renaming your own playlist saves it, refreshes the screen and the library', async () => {
    signIn();
    route.params = { id: 'sonare:gym' };
    let name = 'Gym';
    stub('myPlaylist', async () => makePlaylist({ id: 'sonare:gym', name }));
    stub('myPlaylistTracks', async () => page(songs));
    const update = stub('updatePlaylist', async (_id: string, body: { name: string }) => {
      name = body.name;
      return makePlaylist({ id: 'sonare:gym', name: body.name });
    });
    const reload = jest.spyOn(useLibraryStore.getState(), 'reloadPlaylists').mockResolvedValue();
    const { findByLabelText, getByLabelText, findByText, getByText } = render(<PlaylistDetailScreen />);
    expect(await findByText('Gym')).toBeTruthy();
    fireEvent.press(await findByLabelText('Playlist options'));
    fireEvent.press(getByLabelText('Rename playlist'));
    fireEvent.changeText(getByLabelText('Playlist name'), 'Workout');
    fireEvent.changeText(getByLabelText('Playlist description'), 'New description');
    fireEvent.press(getByText('Save'));
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith('sonare:gym', { name: 'Workout', description: 'New description' }),
    );
    expect(await findByText('Workout')).toBeTruthy();
    await waitFor(() => expect(reload).toHaveBeenCalled());
  });

  it('MOB-PL-007 a refused rename shows the error and leaves the sheet open', async () => {
    signIn();
    route.params = { id: 'sonare:gym' };
    stub('myPlaylist', async () => makePlaylist({ id: 'sonare:gym', name: 'Gym' }));
    stub('myPlaylistTracks', async () => page(songs));
    stub('updatePlaylist', async () => {
      throw new ApiError('That name is taken', 409, 'CONFLICT');
    });
    const { findByLabelText, getByLabelText, findByText, getByText } = render(<PlaylistDetailScreen />);
    expect(await findByText('Gym')).toBeTruthy();
    fireEvent.press(await findByLabelText('Playlist options'));
    fireEvent.press(getByLabelText('Rename playlist'));
    fireEvent.changeText(getByLabelText('Playlist name'), 'Taken');
    fireEvent.press(getByText('Save'));
    expect(await findByText('That name is taken')).toBeTruthy();
    expect(getByLabelText('Playlist name').props.value).toBe('Taken');
  });

  it('MOB-PL-008 Unsave on a saved playlist uses savedPlaylists and removes it', async () => {
    signIn();
    route.params = { id: 'yt:PL_saved' };
    stub('playlist', async () => makePlaylist({ id: 'yt:PL_saved', name: 'Hits', kind: 'online' }));
    stub('playlistTracks', async () => page(songs));
    const savedSpy = stub('savedPlaylists', async () =>
      page([
        {
          id: 'yt:PL_saved',
          name: 'Hits',
          owner: 'Channel',
          trackCount: 2,
          addedAt: Date.now(),
        },
      ]),
    );
    const albumsSpy = stub('libraryAlbums', async () => page([]));
    const setAlbumFavSpy = stub('setAlbumFavourite', async () => ({ ok: true }));

    const { findByLabelText } = render(<PlaylistDetailScreen />);
    const favButton = await findByLabelText('Favourite playlist');

    expect(savedSpy).toHaveBeenCalled();
    expect(albumsSpy).not.toHaveBeenCalled();

    fireEvent.press(favButton);
    await waitFor(() => expect(setAlbumFavSpy).toHaveBeenCalledWith('yt:PL_saved', false, expect.anything()));
  });

  it('MOB-ALB-001 an album shows its artist link and year, and shuffle plays it all', async () => {
    route.params = { id: 'yt:inr' };
    stub('album', async () =>
      makeAlbum({
        id: 'yt:inr',
        title: 'In Rainbows',
        artist: 'Radiohead',
        artistId: 'yt:rh',
        year: 2007,
        trackCount: 2,
      }),
    );
    stub('albumTracks', async () => page(songs));
    const { findByText, getByText, getByLabelText } = render(<AlbumScreen />);
    expect(await findByText('In Rainbows')).toBeTruthy();
    fireEvent.press(getByText('Radiohead'));
    expect(nav.navigate).toHaveBeenCalledWith('Artist', { id: 'yt:rh' });
    expect(getByText(/2007/)).toBeTruthy();
    await findByText('One');
    fireEvent.press(getByLabelText('Shuffle'));
    expect(usePlayerStore.getState().shuffle).toBe(true);
    expect(
      usePlayerStore
        .getState()
        .queue.map((t) => t.id)
        .sort(),
    ).toEqual(songs.map((t) => t.id).sort());
  });

  it('MOB-ALB-002 "Add to queue" appends the whole album', async () => {
    route.params = { id: 'yt:inr' };
    stub('album', async () => makeAlbum({ id: 'yt:inr' }));
    stub('albumTracks', async () => page(songs));
    const now = makeTrack({ title: 'Already playing' });
    usePlayerStore.setState({ currentTrack: now, queue: [now] });
    const { findByText, getByLabelText } = render(<AlbumScreen />);
    await findByText('One');
    fireEvent.press(getByLabelText('Add to queue'));
    expect(usePlayerStore.getState().queue.map((t) => t.id)).toEqual([now.id, ...songs.map((t) => t.id)]);
  });

  it('MOB-ALB-003 the favourite button on an album saves it', async () => {
    signIn();
    route.params = { id: 'yt:inr' };
    stub('album', async () => makeAlbum({ id: 'yt:inr' }));
    stub('albumTracks', async () => page(songs));
    const anyCall = jest.fn();
    for (const k of Object.keys(api) as (keyof typeof api)[])
      if (!['album', 'albumTracks'].includes(k)) jest.spyOn(api, k).mockImplementation(anyCall as never);
    const { findByLabelText } = render(<AlbumScreen />);
    fireEvent.press(await findByLabelText('Favourite album'));
    expect(anyCall).toHaveBeenCalled();
  });

  it('MOB-ART-001 an artist shows their name and albums; album tiles open the album', async () => {
    route.params = { id: 'yt:rh' };
    stub('artist', async () => makeArtist({ id: 'yt:rh', name: 'Radiohead' }));
    stub('artistTopTracks', async () => page(songs));
    stub('artistAlbums', async () => page([makeAlbum({ id: 'yt:kida', title: 'Kid A', year: 2000 })]));
    const { findByText, findByLabelText, queryByText } = render(<ArtistScreen />);
    expect(await findByText('Radiohead')).toBeTruthy();
    expect(queryByText(/listener/i)).toBeNull();
    fireEvent.press(await findByLabelText('Kid A'));
    expect(nav.push).toHaveBeenCalledWith('Album', { id: 'yt:kida' });
  });

  it('MOB-ART-002 following saves to the account; a failure turns it back', async () => {
    signIn();
    route.params = { id: 'yt:rh' };
    stub('artist', async () => makeArtist({ id: 'yt:rh', name: 'Portishead', following: false }));
    stub('artistTopTracks', async () => page([]));
    stub('artistAlbums', async () => page([]));
    const follow = stub('setFollowing', async () => ({ ok: true }));
    const { findByText, getByLabelText } = render(<ArtistScreen />);
    await findByText('Portishead');
    await act(async () => fireEvent.press(getByLabelText('Follow')));
    expect(follow).toHaveBeenCalledWith('yt:rh', true, expect.objectContaining({ id: 'yt:rh' }));
    expect(getByLabelText('Unfollow')).toBeTruthy();
    follow.mockRejectedValueOnce(new Error('offline'));
    await act(async () => fireEvent.press(getByLabelText('Unfollow')));
    expect(getByLabelText('Unfollow')).toBeTruthy();
  });

  it('MOB-ART-003 an artist with no songs says so', async () => {
    route.params = { id: 'yt:rh' };
    stub('artist', async () => makeArtist({ id: 'yt:rh' }));
    stub('artistTopTracks', async () => page([]));
    stub('artistAlbums', async () => page([]));
    const { findByText } = render(<ArtistScreen />);
    expect(await findByText('No songs found for this artist.')).toBeTruthy();
  });
});
