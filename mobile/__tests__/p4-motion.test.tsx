import React from 'react';
import { FlatList } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { AlbumScreen } from '../src/screens/Album';
import { PlaylistDetailScreen } from '../src/screens/PlaylistDetail';
import { LibraryScreen } from '../src/screens/Library';
import { TrackListView } from '../src/components/music/TrackListView';
import { useTrackList } from '../src/hooks/useTrackList';
import { api } from '../src/data/api';
import { useAuthStore } from '../src/data/auth';
import { useModeStore } from '../src/store/mode';
import { usePlayerStore } from '../src/store/player';
import { useDownloadsStore } from '../src/store/downloads';
import { useLibraryStore } from '../src/store/library';
import * as NetInfo from '@react-native-community/netinfo';
import { alice, makeAlbum, makePlaylist, makeTrack, page, route } from '../test-utils';

jest.mock('@react-navigation/native', () => require('../test-utils').navigationMock());

const stub = <K extends keyof typeof api>(name: K, impl: (...args: any[]) => any) =>
  jest.spyOn(api, name).mockImplementation(impl as never);

beforeEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
  route.params = {};
  useModeStore.setState({ mode: 'online' });
  useAuthStore.setState({ status: 'signedIn', user: alice } as never);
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
  (NetInfo.useNetInfo as jest.Mock).mockReturnValue({ isConnected: true, isInternetReachable: true });
  stub('genres', async () => []);
  stub('suggestions', async () => []);
});

describe('motion and load more (Phase 4h)', () => {
  it('MOB-P4-035 Album loads the next page on end reached, with no Load-more button', async () => {
    route.params = { id: 'yt:inr' };
    const one = makeTrack({ title: 'One' });
    const two = makeTrack({ title: 'Two' });
    stub('album', async () => makeAlbum({ id: 'yt:inr', title: 'In Rainbows', trackCount: 2 }));
    const albumTracks = stub('albumTracks', async (_id: string, cursor?: string) =>
      cursor ? page([two]) : { items: [one], meta: { nextCursor: 'c2' } },
    );
    const { findByText, queryByText, UNSAFE_getByType } = render(<AlbumScreen />);
    await findByText('One');
    expect(queryByText('Load more')).toBeNull();
    fireEvent(UNSAFE_getByType(FlatList as never), 'onEndReached');
    expect(await findByText('Two')).toBeTruthy();
    expect(albumTracks).toHaveBeenLastCalledWith('yt:inr', 'c2');
  });

  it('MOB-P4-036 PlaylistDetail loads the next page on end reached (public playlist)', async () => {
    route.params = { id: 'yt:pl1' };
    const one = makeTrack({ title: 'One' });
    const two = makeTrack({ title: 'Two' });
    stub('playlist', async () => makePlaylist({ id: 'yt:pl1', name: 'Mix' }));
    const playlistTracks = stub('playlistTracks', async (_id: string, cursor?: string) =>
      cursor ? page([two]) : { items: [one], meta: { nextCursor: 'c2' } },
    );
    const { findByText, queryByText, UNSAFE_getByType } = render(<PlaylistDetailScreen />);
    await findByText('One');
    expect(queryByText('Load more')).toBeNull();
    fireEvent(UNSAFE_getByType(FlatList as never), 'onEndReached');
    expect(await findByText('Two')).toBeTruthy();
    expect(playlistTracks).toHaveBeenLastCalledWith('yt:pl1', 'c2');
  });

  it('MOB-P4-037 LoadMore appears only as the retry after a failed page load', async () => {
    route.params = { id: 'yt:inr' };
    const one = makeTrack({ title: 'One' });
    const two = makeTrack({ title: 'Two' });
    stub('album', async () => makeAlbum({ id: 'yt:inr', title: 'In Rainbows', trackCount: 2 }));
    let failSecond = true;
    stub('albumTracks', async (_id: string, cursor?: string) => {
      if (!cursor) return { items: [one], meta: { nextCursor: 'c2' } };
      if (failSecond) throw new Error('Network request failed');
      return page([two]);
    });
    const { findByText, findByLabelText, queryByText, UNSAFE_getByType, getByLabelText } = render(<AlbumScreen />);
    await findByText('One');
    expect(queryByText('Load more')).toBeNull();
    fireEvent(UNSAFE_getByType(FlatList as never), 'onEndReached');
    // Failed next page: the retry button is the only LoadMore, and pressing it loads Two.
    expect(await findByLabelText(/load more/i)).toBeTruthy();
    failSecond = false;
    fireEvent.press(getByLabelText(/load more/i));
    expect(await findByText('Two')).toBeTruthy();
  });

  it('MOB-P4-038 selection bar renders with reduced motion (no entering/exiting animation)', async () => {
    jest.spyOn(api, 'libraryTracks').mockResolvedValue(page([makeTrack({ title: 'Solo Song' })]) as never);
    const reduced = jest.spyOn(require('react-native-reanimated'), 'useReducedMotion').mockReturnValue(true);
    const Harness = () => {
      const state = useTrackList({ kind: 'all' });
      return <TrackListView state={state} />;
    };
    const { findByLabelText, UNSAFE_getAllByType } = render(<Harness />);
    fireEvent.press(await findByLabelText('Select'));
    // Bar present (Queue action); animated entering/exiting props are undefined under reduced motion.
    // Queue button label is "Add to queue"; its visible text is "Queue".
    expect(await findByLabelText('Add to queue')).toBeTruthy();
    const animated = UNSAFE_getAllByType('View' as never) as unknown as {
      props: Record<string, unknown> & { style?: { bottom?: number } };
    }[];
    const bars = animated.filter((n) => typeof n.props.style?.bottom === 'number');
    expect(bars.length).toBeGreaterThan(0);
    for (const bar of bars) {
      expect(bar.props.entering).toBeUndefined();
      expect(bar.props.exiting).toBeUndefined();
    }
    expect(reduced).toHaveBeenCalled();
  });

  it('MOB-P4-039 Library active tab indicator exists and content swaps on tab press', async () => {
    jest.spyOn(api, 'libraryTracks').mockResolvedValue(page([makeTrack({ title: 'Library Song' })]) as never);
    jest.spyOn(api, 'libraryAlbums').mockResolvedValue(page([]) as never);
    const { findByText, getByText, UNSAFE_getAllByType } = render(<LibraryScreen />);
    expect(await findByText('Library Song')).toBeTruthy();
    const tabsBefore = UNSAFE_getAllByType('Pressable' as never) as unknown as { props: Record<string, any> }[];
    expect(tabsBefore.some((n) => n.props.accessibilityRole === 'tab')).toBe(true);
    await act(async () => fireEvent.press(getByText('Albums')));
    const tabs = UNSAFE_getAllByType('Pressable' as never) as unknown as { props: Record<string, any> }[];
    const tabNodes = tabs.filter((n) => n.props.accessibilityRole === 'tab');
    expect(tabNodes.map((n) => n.props.accessibilityState?.selected)).toEqual([false, true, false, false, false]);
  });
});
