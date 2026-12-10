import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { MiniPlayer } from '../src/components/music/MiniPlayer';
import { NowPlayingScreen } from '../src/screens/NowPlaying';
import { api } from '../src/data/api';
import { useAuthStore } from '../src/data/auth';
import { useModeStore } from '../src/store/mode';
import { usePlayerStore } from '../src/store/player';
import { useDownloadsStore } from '../src/store/downloads';
import { useLibraryStore } from '../src/store/library';
import * as NetInfo from '@react-native-community/netinfo';
import { alice, makeTrack, nav } from '../test-utils';

jest.mock('@react-navigation/native', () => require('../test-utils').navigationMock());

const stub = <K extends keyof typeof api>(name: K, impl: (...args: any[]) => any) =>
  jest.spyOn(api, name).mockImplementation(impl as never);

const track = makeTrack({ title: 'Morph Song', artist: 'Morph Artist' });

const setQueue = () => usePlayerStore.setState({ currentTrack: track, queue: [track], index: 0, isPlaying: true });

/** The View carrying the PanGestureHandler props (onEnded + onGestureEvent). */
const findPan = (view: ReturnType<typeof render>) => {
  const pans = view.UNSAFE_getAllByType('View' as never) as unknown as { props: Record<string, any> }[];
  return pans.find((n) => typeof n.props.onEnded === 'function' && typeof n.props.onGestureEvent === 'function');
};

/** sharedTransitionTag props on rendered Views (the Artwork image wrappers). */
const tagsOf = (view: ReturnType<typeof render>) => {
  const views = view.UNSAFE_getAllByType('View' as never) as unknown as { props: Record<string, any> }[];
  return views.filter((n) => 'sharedTransitionTag' in n.props).map((n) => n.props.sharedTransitionTag);
};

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
  (NetInfo.useNetInfo as jest.Mock).mockReturnValue({ isConnected: true, isInternetReachable: true });
  stub('genres', async () => []);
  stub('suggestions', async () => []);
});

describe('mini to full player morph (Phase 4j)', () => {
  it('MOB-P4-045 swipe-up on the mini player navigates straight to NowPlaying (no fling)', () => {
    setQueue();
    const view = render(<MiniPlayer />);
    const pan = findPan(view);
    expect(pan).toBeTruthy();
    act(() => pan!.props.onEnded({ nativeEvent: { translationY: -120, velocityY: 0 } }));
    expect(nav.navigate).toHaveBeenCalledTimes(1);
    expect(nav.navigate).toHaveBeenCalledWith('NowPlaying');
  });

  it('MOB-P4-046 tap on the mini player still opens NowPlaying', () => {
    setQueue();
    const view = render(<MiniPlayer />);
    fireEvent.press(view.getByLabelText('Open now playing'));
    expect(nav.navigate).toHaveBeenCalledWith('NowPlaying');
  });

  it('MOB-P4-047 sharedTransitionTag pairs the mini and full artwork by track id', () => {
    setQueue();
    const mini = render(<MiniPlayer />);
    expect(tagsOf(mini)).toContain(`artwork-${track.id}`);
    const full = render(<NowPlayingScreen />);
    expect(tagsOf(full)).toContain(`artwork-${track.id}`);
  });

  it('MOB-P4-048 reduced motion omits the sharedTransitionTag on both players', () => {
    jest.spyOn(require('react-native-reanimated'), 'useReducedMotion').mockReturnValue(true);
    setQueue();
    const mini = render(<MiniPlayer />);
    expect(tagsOf(mini)).toEqual([undefined]);
    const full = render(<NowPlayingScreen />);
    expect(tagsOf(full)).toEqual(expect.arrayContaining([undefined]));
    expect(tagsOf(full)).not.toContain(`artwork-${track.id}`);
  });

  it('MOB-P4-049 leaves the shared element transitions static flag off', () => {
    // Turned on, the flag gave no artwork morph on the emulator and once turned the
    // slide_from_bottom into a hard cut, so NowPlaying keeps the plain native slide.
    const pkg = require('../package.json') as { reanimated?: { staticFeatureFlags?: Record<string, unknown> } };
    expect(pkg.reanimated?.staticFeatureFlags?.ENABLE_SHARED_ELEMENT_TRANSITIONS).toBeUndefined();
  });
});
