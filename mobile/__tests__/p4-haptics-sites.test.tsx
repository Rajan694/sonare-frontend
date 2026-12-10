import React from 'react';
import { StatusBar } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { NowPlayingScreen } from '../src/screens/NowPlaying';
import { SongRow } from '../src/components/music/SongRow';
import { TrackListView } from '../src/components/music/TrackListView';
import { useTrackList } from '../src/hooks/useTrackList';
import { api } from '../src/data/api';
import { useAuthStore } from '../src/data/auth';
import { useModeStore } from '../src/store/mode';
import { usePlayerStore } from '../src/store/player';
import { useDownloadsStore } from '../src/store/downloads';
import { useLibraryStore } from '../src/store/library';
import { useTrackMenuStore } from '../src/store/trackMenu';
import { tap, longPress, toggle } from '../src/lib/haptics';
import * as NetInfo from '@react-native-community/netinfo';
import { alice, makeTrack, page } from '../test-utils';

jest.mock('@react-navigation/native', () => require('../test-utils').navigationMock());
jest.mock('../src/lib/haptics', () => ({ tap: jest.fn(), longPress: jest.fn(), toggle: jest.fn() }));

const stub = <K extends keyof typeof api>(name: K, impl: (...args: any[]) => any) =>
  jest.spyOn(api, name).mockImplementation(impl as never);

const track = makeTrack({ title: 'Haptic Song', artist: 'Haptic Artist' });

beforeEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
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
  useTrackMenuStore.setState({ track: null, view: 'menu', extraAction: undefined });
  (NetInfo.useNetInfo as jest.Mock).mockReturnValue({ isConnected: true, isInternetReachable: true });
  stub('genres', async () => []);
  stub('suggestions', async () => []);
});

describe('status bar and haptics call sites (Phase 4i)', () => {
  it('MOB-P4-040 liking a song taps once; unliking taps again', async () => {
    stub('setFavourite', async () => ({ ok: true }));
    await act(async () => useLibraryStore.getState().toggleFavourite(track));
    expect(tap).toHaveBeenCalledTimes(1);
    expect(useLibraryStore.getState().favouriteIds[track.id]).toBe(true);
    await act(async () => useLibraryStore.getState().toggleFavourite(track));
    expect(tap).toHaveBeenCalledTimes(2);
    expect(longPress).not.toHaveBeenCalled();
    expect(toggle).not.toHaveBeenCalled();
  });

  it('MOB-P4-041 long-press opening the track menu calls longPress haptic', () => {
    const view = render(<SongRow track={track} index={0} showIndex onPress={() => {}} />);
    fireEvent(view.getByLabelText(`Haptic Song by Haptic Artist`), 'longPress');
    expect(longPress).toHaveBeenCalledTimes(1);
    expect(useTrackMenuStore.getState().track?.id).toBe(track.id);
    expect(tap).not.toHaveBeenCalled();
  });

  it('MOB-P4-042 entering selection mode calls toggle haptic', async () => {
    stub('libraryTracks', async () => page([track]) as never);
    const Harness = () => {
      const state = useTrackList({ kind: 'all' });
      return <TrackListView state={state} />;
    };
    const { findByLabelText } = render(<Harness />);
    fireEvent.press(await findByLabelText('Select'));
    expect(toggle).toHaveBeenCalledTimes(1);
    expect(tap).not.toHaveBeenCalled();
  });

  it('MOB-P4-043 NowPlaying swipe-to-skip past the threshold taps (below it does not)', async () => {
    const second = makeTrack({ title: 'Second Song' });
    usePlayerStore.setState({ currentTrack: track, queue: [track, second], index: 0, isPlaying: true });
    const view = render(<NowPlayingScreen />);
    const pans = view.UNSAFE_getAllByType('View' as never) as unknown as { props: Record<string, any> }[];
    const pan = pans.find((n) => typeof n.props.onEnded === 'function' && typeof n.props.onGestureEvent === 'function');
    expect(pan).toBeTruthy();
    // Small swipe: snapped back, no haptic.
    act(() => pan!.props.onEnded({ nativeEvent: { translationX: 10 } }));
    expect(tap).not.toHaveBeenCalled();
    // Past the threshold: skip + one tap.
    await act(async () => pan!.props.onEnded({ nativeEvent: { translationX: -120 } }));
    expect(tap).toHaveBeenCalledTimes(1);
    expect(usePlayerStore.getState().currentTrack?.id).toBe(second.id);
  });

  it('MOB-P4-044 NowPlaying renders Screen with a transparent status bar', () => {
    usePlayerStore.setState({ currentTrack: track, queue: [track], index: 0, isPlaying: true });
    const view = render(<NowPlayingScreen />);
    const bar = view.UNSAFE_getByType(StatusBar as never) as unknown as { props: Record<string, unknown> };
    expect(bar.props.backgroundColor).toBe('transparent');
    expect(bar.props.translucent).toBe(true);
    expect(bar.props.barStyle).toBe('light-content');
  });
});
