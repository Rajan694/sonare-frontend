import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import * as Reanimated from 'react-native-reanimated';
import { MiniPlayer } from '../src/components/music/MiniPlayer';
import { NowPlayingStandIn } from '../src/components/music/NowPlayingStandIn';
import { NowPlayingScreen } from '../src/screens/NowPlaying';
import { SHEET_CLOSED, nowPlayingState, sheetOffset, sheetReady } from '../src/lib/nowPlayingSheet';
import { api } from '../src/data/api';
import { useAuthStore } from '../src/data/auth';
import { useModeStore } from '../src/store/mode';
import { usePlayerStore } from '../src/store/player';
import { useDownloadsStore } from '../src/store/downloads';
import { useLibraryStore } from '../src/store/library';
import { useLyricsAvailabilityStore } from '../src/store/lyricsAvailability';
import * as NetInfo from '@react-native-community/netinfo';
import { alice, makeTrack, nav } from '../test-utils';

jest.mock('@react-navigation/native', () => require('../test-utils').navigationMock());

const HEIGHT = 915; // jest.setup.js's window
const song = makeTrack({ title: 'Stand Song', artist: 'Stand Artist' });
const next = makeTrack({ title: 'Next Song', artist: 'Next Artist' });
const hidden = { includeHiddenElements: true };

type Style = { opacity?: number; backgroundColor?: string; transform?: { translateY: number }[] };
/** A style array, nested as the animated views leave it, merged into one object. */
const flat = (style: unknown): Style =>
  ([style] as unknown[]).flat(Infinity).reduce<Style>((all, one) => ({ ...all, ...(one as Style) }), {});
const styleOf = (view: ReturnType<typeof render>, testID: string) => flat(view.getByTestId(testID, hidden).props.style);

beforeEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
  jest.useFakeTimers();
  sheetOffset.value = SHEET_CLOSED;
  sheetReady.value = false;
  nowPlayingState.standInDrawn = false;
  nowPlayingState.screenMounted = false;
  useModeStore.setState({ mode: 'online' });
  useAuthStore.setState({ status: 'signedIn', user: alice } as never);
  usePlayerStore.setState({
    currentTrack: song,
    queue: [song, next],
    index: 0,
    isPlaying: true,
    positionMs: 0,
    durationMs: 0,
  });
  useDownloadsStore.setState({ items: {} });
  useLibraryStore.setState({ favouriteIds: {}, playlists: [] });
  (NetInfo.useNetInfo as jest.Mock).mockReturnValue({ isConnected: true, isInternetReachable: true });
  // Never answers: the waveform stays a placeholder and draws nothing late.
  jest.spyOn(api, 'peaks').mockReturnValue(new Promise(() => {}) as never);
});

afterEach(() => {
  jest.useRealTimers();
});

/** Springs that wait to be landed: the callbacks they were given, to call by hand. */
const holdSprings = () => {
  const landed: ((finished: boolean) => void)[] = [];
  jest.spyOn(Reanimated, 'withSpring').mockImplementation(((to: number, _config: unknown, done?: never) => {
    if (done) landed.push(done);
    return to;
  }) as never);
  return landed;
};

/** Reactions that run after every render, as the shared values they read stand then. */
const runReactions = () => {
  jest.spyOn(Reanimated, 'useAnimatedReaction').mockImplementation(((
    prepare: () => unknown,
    react: (now: unknown, was: unknown) => void,
  ) => {
    const was = React.useRef<unknown>(null);
    React.useEffect(() => {
      const now = prepare();
      react(now, was.current);
      was.current = now;
    });
  }) as never);
};

describe('Now Playing stand-in', () => {
  it('MOB-NPS-001 draws the song and Up Next a moment after it shows, hidden from touch and accessibility', () => {
    const view = render(<NowPlayingStandIn />);
    expect(view.queryByText('Stand Song', hidden)).toBeNull();
    expect(nowPlayingState.standInDrawn).toBe(false);

    act(() => jest.advanceTimersByTime(1500));
    expect(view.getByText('Stand Song', hidden)).toBeTruthy();
    // Nothing to find for a screen reader or a tap: the real screen is the one that answers.
    expect(view.queryByText('Stand Song')).toBeNull();
    expect(view.getByTestId('now-playing-stand-in-sheet', hidden).props.pointerEvents).toBe('none');
    expect(view.getByTestId('now-playing-stand-in-backdrop', hidden).props.pointerEvents).toBe('none');
    expect(nowPlayingState.standInDrawn).toBe(true);
    // Up Next comes along on the way up, so nothing pops in when the real screen takes over.
    expect(view.getByText('Next Song', hidden)).toBeTruthy();
    expect(view.queryByText('Next Song')).toBeNull();
  });

  it('MOB-NPS-002 follows the sheet, dims the screen behind, and rests once Now Playing is ready', () => {
    const view = render(<NowPlayingStandIn />);
    act(() => jest.advanceTimersByTime(1500));
    // Resting: below the window and not drawn.
    expect(styleOf(view, 'now-playing-stand-in-sheet')).toMatchObject({ opacity: 0 });
    expect(styleOf(view, 'now-playing-stand-in-sheet').transform?.[0].translateY).toBe(HEIGHT);

    // A swipe has the sheet's top edge 300 down the window.
    sheetOffset.value = 300;
    view.rerender(<NowPlayingStandIn />);
    const sheet = styleOf(view, 'now-playing-stand-in-sheet');
    expect(sheet.opacity).toBe(1);
    expect(sheet.transform?.[0].translateY).toBe(300);
    expect(styleOf(view, 'now-playing-stand-in-backdrop').opacity).toBeCloseTo(1 - 300 / HEIGHT);
    // The theme's own scrim, as the other sheets dim with (Dark's here).
    expect(styleOf(view, 'now-playing-stand-in-backdrop').backgroundColor).toBe('rgba(0, 0, 0, 0.6)');

    // The real screen has settled open: it takes the backdrop, and the stand-in rests.
    sheetOffset.value = 0;
    sheetReady.value = true;
    view.rerender(<NowPlayingStandIn />);
    expect(styleOf(view, 'now-playing-stand-in-sheet')).toMatchObject({ opacity: 0 });
    expect(styleOf(view, 'now-playing-stand-in-backdrop').opacity).toBe(0);
  });

  it('MOB-NPS-003 leaves the lyrics check to the real screen', () => {
    const check = jest.spyOn(useLyricsAvailabilityStore.getState(), 'check').mockResolvedValue();
    const view = render(<NowPlayingStandIn />);
    act(() => jest.advanceTimersByTime(1500));
    expect(view.getByText('Stand Song', hidden)).toBeTruthy();
    expect(check).not.toHaveBeenCalled();

    render(<NowPlayingScreen />);
    expect(check).toHaveBeenCalledWith(song, expect.anything());
  });

  it('MOB-NPS-004 a tap slides the stand-in up and opens Now Playing once it is up; without it, opens at once', () => {
    const view = render(<MiniPlayer />);
    fireEvent.press(view.getByLabelText('Open now playing'));
    expect(nav.navigate).toHaveBeenCalledWith('NowPlaying');
    expect(sheetOffset.value).toBe(SHEET_CLOSED);

    nowPlayingState.standInDrawn = true;
    const landed = holdSprings();
    fireEvent.press(view.getByLabelText('Open now playing'));
    expect(sheetOffset.value).toBe(0);
    // On its way up: Now Playing waits, so loading it doesn't stop the sheet halfway.
    expect(nav.navigate).toHaveBeenCalledTimes(1);
    act(() => landed[0](true));
    expect(nav.navigate).toHaveBeenCalledTimes(2);
  });

  it('MOB-NPS-005 Now Playing opening onto a sheet already up settles at once, takes over, and resets on close', () => {
    sheetOffset.value = 0;
    const view = render(<NowPlayingScreen />);
    expect(nowPlayingState.screenMounted).toBe(true);
    // Settled: Up Next is drawn straight away.
    expect(view.getByText('Up next')).toBeTruthy();
    expect(view.getByText('Next Song')).toBeTruthy();
    expect(sheetReady.value).toBe(false);

    act(() => jest.advanceTimersByTime(250));
    expect(sheetReady.value).toBe(true);

    view.unmount();
    expect(nowPlayingState.screenMounted).toBe(false);
    expect(sheetReady.value).toBe(false);
    expect(sheetOffset.value).toBe(SHEET_CLOSED);
  });

  it('MOB-NPS-006 Now Playing opened from a tap without the stand-in slides itself up', () => {
    const view = render(<NowPlayingScreen />);
    // The test spring lands at once.
    expect(sheetOffset.value).toBe(0);
    expect(view.getByText('Up next')).toBeTruthy();
  });
  it('MOB-NPS-007 takes touches while the sheet is up on the stand-in alone, and lets them through otherwise', () => {
    runReactions();
    const view = render(<NowPlayingStandIn />);
    act(() => jest.advanceTimersByTime(1500));
    const backdrop = () => view.getByTestId('now-playing-stand-in-backdrop', hidden).props.pointerEvents;
    expect(backdrop()).toBe('none');

    // On its way up: a tap there must not reach the screen behind.
    sheetOffset.value = 300;
    view.rerender(<NowPlayingStandIn />);
    expect(backdrop()).toBe('auto');

    // Now Playing is ready over it.
    sheetOffset.value = 0;
    sheetReady.value = true;
    view.rerender(<NowPlayingStandIn />);
    expect(backdrop()).toBe('none');

    // Closed again.
    sheetReady.value = false;
    sheetOffset.value = SHEET_CLOSED;
    view.rerender(<NowPlayingStandIn />);
    expect(backdrop()).toBe('none');
  });

  it('MOB-NPS-008 a sheet held mid-swipe stays; one open with no Now Playing to follow is put away', () => {
    runReactions();
    const view = render(<NowPlayingStandIn />);
    sheetOffset.value = 300;
    view.rerender(<NowPlayingStandIn />);
    act(() => jest.advanceTimersByTime(10_000));
    expect(sheetOffset.value).toBe(300);

    sheetOffset.value = 0;
    view.rerender(<NowPlayingStandIn />);
    act(() => jest.advanceTimersByTime(3999));
    expect(sheetOffset.value).toBe(0);
    act(() => jest.advanceTimersByTime(1));
    expect(sheetOffset.value).toBe(SHEET_CLOSED);
  });

  it('MOB-NPS-009 with the stand-in drawn, a swipe opens Now Playing once the sheet is up; a short one puts it away', () => {
    nowPlayingState.standInDrawn = true;
    const landed = holdSprings();
    const view = render(<MiniPlayer />);
    const pan = view.UNSAFE_root.findAll((n) => !!n.props.gesture?.config)[0].props.gesture.config;

    act(() => pan.onActivate({ translationY: -12, velocityY: 0 }));
    act(() => pan.onUpdate({ translationY: -400, velocityY: 0 }));
    expect(nav.navigate).not.toHaveBeenCalled();
    act(() => pan.onDeactivate({ translationY: -400, velocityY: -800, canceled: false }));
    expect(sheetOffset.value).toBe(0);
    expect(nav.navigate).not.toHaveBeenCalled();
    act(() => landed[landed.length - 1](true));
    expect(nav.navigate).toHaveBeenCalledTimes(1);
    expect(nav.navigate).toHaveBeenCalledWith('NowPlaying');

    // A short swipe slides back down, and the stand-in is put away with nothing to open.
    sheetOffset.value = SHEET_CLOSED;
    act(() => pan.onActivate({ translationY: -12, velocityY: 0 }));
    act(() => pan.onUpdate({ translationY: -40, velocityY: 0 }));
    act(() => pan.onDeactivate({ translationY: -40, velocityY: 0, canceled: false }));
    expect(sheetOffset.value).toBe(HEIGHT);
    act(() => landed[landed.length - 1](true));
    expect(sheetOffset.value).toBe(SHEET_CLOSED);
    expect(nav.navigate).toHaveBeenCalledTimes(1);
  });
});
