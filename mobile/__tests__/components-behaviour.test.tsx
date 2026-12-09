import React from 'react';
import { IconButton } from '../src/components/ui/IconButton';
import { Alert, Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { BrandMark } from '../src/components/ui/BrandMark';
import Icon from '../src/components/ui/Icon';
import { GuestPrompt } from '../src/components/ui/GuestPrompt';
import { Sheet } from '../src/components/ui/Sheet';
import { Toast } from '../src/components/ui/Toast';
import { Artwork } from '../src/components/music/Artwork';
import { MiniPlayer } from '../src/components/music/MiniPlayer';
import { TrackMenuHost } from '../src/components/music/TrackMenuHost';
import { Waveform } from '../src/components/music/Waveform';
import { EqualizerBars } from '../src/components/music/EqualizerBars';
import { SourceGlyph } from '../src/components/music/SourceGlyph';
import { DownloadAllButton } from '../src/components/music/DownloadAllButton';
import { TrackDownloadButton } from '../src/components/music/TrackDownloadButton';
import { useAuthStore } from '../src/data/auth';
import { navigationRef } from '../src/data/accountGate';
import { useModeStore } from '../src/store/mode';
import { usePlayerStore } from '../src/store/player';
import { useDownloadsStore } from '../src/store/downloads';
import { useLibraryStore } from '../src/store/library';
import { useTrackMenuStore } from '../src/store/trackMenu';
import { useLocalMusicStore } from '../src/store/localMusic';
import { alice, makeDownload, makePlaylist, makeTrack, nav, answerAccountPrompt } from '../test-utils';

jest.mock('@react-navigation/native', () => require('../test-utils').navigationMock());

const song = makeTrack({ title: 'Reckoner', artist: 'Radiohead' });
const later = makeTrack({ title: 'Later' });

/** A downloads store whose actions are spies. */
const downloadsWith = (items: Record<string, ReturnType<typeof makeDownload>>) => {
  const actions = {
    enqueue: jest.fn(() => 1),
    pause: jest.fn(async () => {}),
    resume: jest.fn(),
    remove: jest.fn(async () => ({ fileDeleted: true })),
  };
  useDownloadsStore.setState({
    items,
    location: { label: 'Music/Sonare' } as never,
    ...actions,
  } as never);
  return actions;
};

beforeEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
  useAuthStore.setState({ status: 'guest', user: null } as never);
  useModeStore.setState({ mode: 'online' });
  usePlayerStore.setState({
    currentTrack: song,
    queue: [song, later],
    index: 0,
    isPlaying: true,
    positionMs: 50_000,
    durationMs: 200_000,
  });
  useLibraryStore.setState({ favouriteIds: {}, playlists: [] });
  useTrackMenuStore.setState({
    track: null,
    view: 'menu',
    extraAction: undefined,
  });
  downloadsWith({});
});

describe('small pieces', () => {
  it('MOB-COMP-002 BrandMark is decorative and drawn at the requested size', () => {
    const { toJSON } = render(<BrandMark size={56} />);
    const root = toJSON() as { props: Record<string, unknown> };
    expect(root.props).toMatchObject({
      width: 56,
      height: 56,
      accessibilityElementsHidden: true,
    });
  });

  it('MOB-COMP-007 Icon draws the mapped glyph at its size and colour, and nothing for an unknown name', () => {
    const { toJSON, rerender } = render(<Icon name="play" size={24} color="#00E28A" />);
    const el = toJSON() as { type: string; props: Record<string, unknown> };
    // The design's own glyph: play is a solid shape, so the colour is its fill.
    expect(el.type).toBe('Svg');
    expect(el.props).toMatchObject({ testID: 'icon-play', width: 24, height: 24, fill: '#00E28A', stroke: 'none' });
    rerender(<Icon name="search" size={20} color="#9A9AA8" />);
    expect((toJSON() as { props: Record<string, unknown> }).props).toMatchObject({
      testID: 'icon-search',
      fill: 'none',
      stroke: '#9A9AA8',
    });
    rerender(<Icon name={'no-such-icon' as never} />);
    expect(toJSON()).toBeNull();
  });

  it('MOB-COMP-022 EqualizerBars draws three bars in the given colour', () => {
    const { toJSON } = render(<EqualizerBars isPlaying color="#00E28A" />);
    const bars = (toJSON() as unknown as { children: { props: { style: object[] } }[] }).children;
    expect(bars).toHaveLength(3);
    for (const bar of bars)
      expect(bar.props.style).toEqual(
        expect.arrayContaining([expect.objectContaining({ backgroundColor: '#00E28A' })]),
      );
  });

  it('MOB-COMP-048 small icon buttons keep their look but take taps over 48 dp', () => {
    const small = render(<IconButton icon={null} onPress={() => {}} accessibilityLabel="Small" size={32} />);
    expect(small.getByLabelText('Small').props.hitSlop).toBe(8);
    const big = render(<IconButton icon={null} onPress={() => {}} accessibilityLabel="Big" size={44} />);
    expect(big.getByLabelText('Big').props.hitSlop).toBe(2);
  });

  it('MOB-COMP-023 SourceGlyph marks songs on this device with a gold phone; songs that stream get no mark', () => {
    const local = render(<SourceGlyph source="local" size={20} />);
    expect(JSON.stringify(local.toJSON())).toMatch(/icon-smartphone.*#FFC24D/);
    expect(JSON.stringify(local.toJSON())).toContain('"width":12');
    expect(local.getByLabelText('On this device')).toBeTruthy();
    const server = render(<SourceGlyph source="server" />);
    expect(server.toJSON()).toBeNull();
  });

  it('MOB-COMP-013 Toast shows its message and detail, and fades out when hidden without catching taps', () => {
    const { getByText, rerender, toJSON } = render(
      <Toast
        visible
        message="Offline Mode enabled"
        subtext="Showing music on this phone"
        mode="offline"
        action={{ label: 'Undo', onPress: jest.fn() }}
      />,
    );
    expect(getByText('Offline Mode enabled')).toBeTruthy();
    expect(getByText('Showing music on this phone')).toBeTruthy();
    rerender(<Toast visible={false} message="Offline Mode enabled" action={{ label: 'Undo', onPress: jest.fn() }} />);
    expect(JSON.stringify(toJSON())).toContain('"opacity":0');
    // Every view from the root down to the faded box lets taps through to the list underneath.
    type Node = { props: { pointerEvents?: string }; children?: (Node | string)[] | null };
    const chain: (string | undefined)[] = [];
    for (let node = toJSON() as unknown as Node | undefined; node;) {
      chain.push(node.props.pointerEvents);
      if (node.props.pointerEvents === 'none') break;
      node = node.children?.find((c): c is Node => typeof c !== 'string');
    }
    expect(chain.at(-1)).toBe('none');
    expect(chain.every((p) => p === 'box-none' || p === 'none')).toBe(true);
  });
});

describe('artwork', () => {
  it('MOB-COMP-017 shows the image, falls back to the second url, then to a plain tile', () => {
    const { UNSAFE_queryAllByType, toJSON } = render(
      <Artwork uri="https://img/a-640.jpg" fallbackUri="https://img/a-300.jpg" size={84} />,
    );
    const img = () => UNSAFE_queryAllByType('Image' as never)[0];
    expect(img().props.source).toEqual({ uri: 'https://img/a-640.jpg' });
    act(() => img().props.onError());
    expect(img().props.source).toEqual({ uri: 'https://img/a-300.jpg' });
    act(() => img().props.onError());
    expect(UNSAFE_queryAllByType('Image' as never)).toHaveLength(0);
    expect((toJSON() as unknown as { props: { style: object } }).props.style).toEqual({
      width: 84,
      height: 84,
    });
  });

  it('MOB-COMP-036 without an image, a gradient is drawn, with rings when asked', () => {
    const { UNSAFE_queryAllByType } = render(<Artwork gradient={['#111111', '#222222']} size={124} rings />);
    expect(UNSAFE_queryAllByType('Stop' as never).map((s) => s.props.stopColor)).toEqual(['#111111', '#222222']);
    expect(UNSAFE_queryAllByType('Circle' as never)).toHaveLength(3);
  });
});

describe('account prompts and sheets', () => {
  it('MOB-COMP-006 GuestPrompt offers to create an account or sign in', () => {
    const { getByText } = render(
      <GuestPrompt icon="user" title="Sign in to save" body="Create playlists across devices" />,
    );
    expect(getByText('Sign in to save')).toBeTruthy();
    fireEvent.press(getByText('Create account'));
    fireEvent.press(getByText('Sign in'));
    expect(nav.navigate.mock.calls).toEqual([
      ['SignIn', { mode: 'signup' }],
      ['SignIn', { mode: 'signin' }],
    ]);
  });

  it('MOB-COMP-010 Sheet shows its content, closes from the backdrop or back button, and unmounts when closed', () => {
    const onClose = jest.fn();
    const { getByText, getByLabelText, UNSAFE_getByType, rerender, queryByText } = render(
      <Sheet visible onClose={onClose}>
        <Text>Sheet Content</Text>
      </Sheet>,
    );
    expect(getByText('Sheet Content')).toBeTruthy();
    fireEvent.press(getByLabelText('Close'));
    UNSAFE_getByType('Modal' as never).props.onRequestClose();
    expect(onClose).toHaveBeenCalledTimes(2);
    rerender(
      <Sheet visible={false} onClose={onClose}>
        <Text>Sheet Content</Text>
      </Sheet>,
    );
    expect(queryByText('Sheet Content')).toBeNull();
  });
});

describe('mini player', () => {
  it('MOB-COMP-019 shows the song, pauses, skips, hearts, and opens Now Playing', () => {
    const toggle = jest.spyOn(useLibraryStore.getState(), 'toggleFavourite').mockResolvedValue();
    const { getByLabelText, getByText } = render(<MiniPlayer />);
    expect(getByText('Reckoner')).toBeTruthy();
    fireEvent.press(getByLabelText('Pause'));
    expect(usePlayerStore.getState().isPlaying).toBe(false);
    useAuthStore.setState({ status: 'signedIn', user: alice } as never);
    fireEvent.press(getByLabelText('Add to favourites'));
    expect(toggle).toHaveBeenCalledWith(song);
    fireEvent.press(getByLabelText('Next track'));
    expect(usePlayerStore.getState().currentTrack?.id).toBe(later.id);
    fireEvent.press(getByLabelText('Open now playing'));
    expect(nav.navigate).toHaveBeenCalledWith('NowPlaying');
  });

  it('MOB-COMP-037 is hidden when nothing is loaded, and shows a saved song as on the phone', () => {
    usePlayerStore.setState({ currentTrack: null });
    const empty = render(<MiniPlayer />);
    expect(empty.toJSON()).toBeNull();
    usePlayerStore.setState({ currentTrack: song });
    useDownloadsStore.setState({ items: { [song.id]: makeDownload(song) } });
    const saved = render(<MiniPlayer />);
    expect(JSON.stringify(saved.toJSON())).toContain('icon-smartphone');
  });

  it('MOB-COMP-045 a guest hearting from the mini player is asked to sign up; nothing is saved', () => {
    const navigate = jest.spyOn(navigationRef, 'navigate').mockImplementation(() => {});
    jest.spyOn(navigationRef, 'isReady').mockReturnValue(true);
    const toggle = jest.spyOn(useLibraryStore.getState(), 'toggleFavourite').mockResolvedValue();
    const { getByLabelText } = render(<MiniPlayer />);
    fireEvent.press(getByLabelText('Add to favourites'));
    answerAccountPrompt();
    expect(navigate).toHaveBeenCalledWith('SignIn', { reason: 'Create a free account to save songs you love.' });
    expect(toggle).not.toHaveBeenCalled();
    useAuthStore.setState({ status: 'signedIn', user: alice } as never);
    fireEvent.press(getByLabelText('Add to favourites'));
    expect(toggle).toHaveBeenCalledWith(song);
  });

  it('MOB-COMP-046 a playback error turns the play button into Retry, which reloads the song', () => {
    usePlayerStore.setState({ error: 'Playback failed' });
    const { getByLabelText, queryByLabelText } = render(<MiniPlayer />);
    expect(queryByLabelText('Play')).toBeNull();
    const before = usePlayerStore.getState().playId;
    fireEvent.press(getByLabelText('Retry'));
    expect(usePlayerStore.getState()).toMatchObject({ error: null, isPlaying: true, playId: before + 1 });
  });
});

describe('song menu', () => {
  const open = (options?: Parameters<ReturnType<typeof useTrackMenuStore.getState>['open']>[1]) => {
    const utils = render(<TrackMenuHost />);
    act(() => useTrackMenuStore.getState().open(song, options));
    return utils;
  };

  it('MOB-COMP-020 "Play next" and "Add to queue" go to the player and close the menu', () => {
    usePlayerStore.setState({ currentTrack: later, queue: [later] });
    const { getByLabelText } = open();
    fireEvent.press(getByLabelText('Add to queue'));
    expect(usePlayerStore.getState().queue.map((t) => t.id)).toEqual([later.id, song.id]);
    expect(useTrackMenuStore.getState().track).toBeNull();
    act(() => useTrackMenuStore.getState().open(song));
    fireEvent.press(getByLabelText('Play next'));
    expect(usePlayerStore.getState().queue[1].id).toBe(song.id);
  });

  it('MOB-COMP-044 "Go to album" and "Go to artist" open those pages, closing Now Playing first', () => {
    const withAlbum = makeTrack({ albumId: 'yt:alb', artistId: 'yt:art' });
    const navigate = jest.spyOn(navigationRef, 'navigate').mockImplementation(() => {});
    const dispatch = jest.spyOn(navigationRef, 'dispatch').mockImplementation(() => {});
    jest.spyOn(navigationRef, 'isReady').mockReturnValue(true);
    jest
      .spyOn(navigationRef, 'getRootState')
      .mockReturnValue({ index: 1, routes: [{ name: 'Tabs' }, { name: 'NowPlaying' }] } as never);
    const { getByLabelText, queryByLabelText } = render(<TrackMenuHost />);
    act(() => useTrackMenuStore.getState().open(withAlbum));
    fireEvent.press(getByLabelText('Go to album'));
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'POP_TO_TOP' }));
    expect(navigate).toHaveBeenLastCalledWith(
      'Tabs',
      expect.objectContaining({ params: { screen: 'Album', params: { id: 'yt:alb' } } }),
    );
    act(() => useTrackMenuStore.getState().open(withAlbum));
    fireEvent.press(getByLabelText('Go to artist'));
    expect(navigate).toHaveBeenLastCalledWith(
      'Tabs',
      expect.objectContaining({ params: { screen: 'Artist', params: { id: 'yt:art' } } }),
    );
    // A song without an album has no "Go to album", and one whose artist id the Artist
    // screen can't open (a local file) has no "Go to artist".
    act(() => useTrackMenuStore.getState().open(makeTrack()));
    expect(queryByLabelText('Go to album')).toBeNull();
    act(() => useTrackMenuStore.getState().open(makeTrack({ artistId: 'local:x' })));
    expect(queryByLabelText('Go to artist')).toBeNull();
  });

  it('MOB-COMP-038 a guest choosing favourites or playlists is asked to create an account', () => {
    const navigate = jest.spyOn(navigationRef, 'navigate').mockImplementation(() => {});
    jest.spyOn(navigationRef, 'isReady').mockReturnValue(true);
    const { getByLabelText } = open();
    fireEvent.press(getByLabelText('Add to favourites'));
    answerAccountPrompt();
    expect(navigate).toHaveBeenLastCalledWith('SignIn', {
      reason: 'Create a free account to save songs you love.',
    });
    act(() => useTrackMenuStore.getState().open(song));
    fireEvent.press(getByLabelText('Add to playlist'));
    answerAccountPrompt();
    expect(navigate).toHaveBeenLastCalledWith('SignIn', {
      reason: 'Create a free account to make playlists.',
    });
  });

  it('MOB-COMP-039 a signed-in user picks a playlist, or names a new one, to add the song to', async () => {
    useAuthStore.setState({ status: 'signedIn', user: alice } as never);
    useLibraryStore.setState({
      playlists: [makePlaylist({ id: 'sonare:gym', name: 'Gym', trackCount: 3 })],
    });
    const add = jest.spyOn(useLibraryStore.getState(), 'addToPlaylist').mockResolvedValue();
    const create = jest
      .spyOn(useLibraryStore.getState(), 'createPlaylist')
      .mockResolvedValue(makePlaylist({ id: 'sonare:new' }));
    const { getByLabelText } = open();
    fireEvent.press(getByLabelText('Add to playlist'));
    await act(async () => fireEvent.press(getByLabelText('Add to Gym')));
    expect(add).toHaveBeenCalledWith('sonare:gym', [song]);
    expect(useTrackMenuStore.getState().track).toBeNull();

    act(() => useTrackMenuStore.getState().open(song, { view: 'playlists' }));
    fireEvent.changeText(getByLabelText('New playlist name'), '  Late ');
    await act(async () => fireEvent.press(getByLabelText('Create playlist')));
    expect(create).toHaveBeenCalledWith('Late');
    expect(add).toHaveBeenLastCalledWith('sonare:new', [song]);
  });

  it('MOB-COMP-040 a playlist that cannot be updated shows why and stays open', async () => {
    useAuthStore.setState({ status: 'signedIn', user: alice } as never);
    useLibraryStore.setState({
      playlists: [makePlaylist({ id: 'sonare:gym', name: 'Gym' })],
    });
    jest.spyOn(useLibraryStore.getState(), 'addToPlaylist').mockRejectedValue(new Error('Playlist is full'));
    const { getByLabelText, findByText } = open({ view: 'playlists' });
    await act(async () => fireEvent.press(getByLabelText('Add to Gym')));
    expect(await findByText('Playlist is full')).toBeTruthy();
    expect(useTrackMenuStore.getState().track?.id).toBe(song.id);
  });

  it("MOB-COMP-041 the download item follows the song's download state, and hides offline", () => {
    const dl = downloadsWith({});
    const { getByLabelText, queryByLabelText } = open();
    fireEvent.press(getByLabelText('Download'));
    expect(dl.enqueue).toHaveBeenCalledWith([song]);
    downloadsWith({ [song.id]: makeDownload(song, { status: 'downloading' }) });
    act(() => useTrackMenuStore.getState().open(song));
    expect(getByLabelText('Pause download')).toBeTruthy();
    downloadsWith({ [song.id]: makeDownload(song, { status: 'paused' }) });
    act(() => useTrackMenuStore.getState().open(song));
    expect(getByLabelText('Resume download')).toBeTruthy();
    downloadsWith({});
    useModeStore.setState({ mode: 'offline' });
    act(() => useTrackMenuStore.getState().open(song));
    expect(queryByLabelText('Download')).toBeNull();
  });

  it('MOB-COMP-042 a screen can add its own action, e.g. "Remove from playlist"', () => {
    const onPress = jest.fn();
    const { getByLabelText } = open({
      extraAction: { label: 'Remove from playlist', onPress },
    });
    fireEvent.press(getByLabelText('Remove from playlist'));
    expect(onPress).toHaveBeenCalled();
    expect(useTrackMenuStore.getState().track).toBeNull();
  });
});

describe('waveform', () => {
  it('MOB-COMP-021 tapping seeks to that fraction; played bars are coloured by mode', () => {
    const onSeek = jest.fn();
    const { getByLabelText, UNSAFE_getAllByType } = render(
      <Waveform trackId="t" progress={0.5} mode="offline" peaks={[1, 2, 3, 4]} onSeek={onSeek} />,
    );
    const wave = getByLabelText('Seek');
    expect(wave.props.accessibilityValue).toEqual({
      min: 0,
      max: 100,
      now: 50,
    });
    fireEvent(wave, 'layout', { nativeEvent: { layout: { width: 200 } } });
    fireEvent.press(wave, { nativeEvent: { locationX: 150 } });
    fireEvent.press(wave, { nativeEvent: { locationX: 999 } });
    expect(onSeek.mock.calls.map((c) => c[0])).toEqual([0.75, 1]);
    const bars = UNSAFE_getAllByType('View' as never).filter((v) => v.props.style?.width);
    expect(bars.map((b) => b.props.style.backgroundColor)).toEqual(['#FFC24D', '#FFC24D', '#FFFFFF', '#33333B']);
  });

  it('MOB-COMP-043 without a seek handler the waveform cannot be tapped', () => {
    const { getByLabelText } = render(<Waveform trackId="t" progress={0} mode="online" />);
    expect(getByLabelText('Seek').props.disabled).toBe(true);
  });
});

describe('download buttons', () => {
  it('MOB-COMP-025 one song: download, pause while running, resume, delete once saved; nothing for local files', async () => {
    let dl = downloadsWith({});
    const { getByLabelText, rerender, toJSON } = render(<TrackDownloadButton track={song} />);
    fireEvent.press(getByLabelText('Download'));
    expect(dl.enqueue).toHaveBeenCalledWith([song]);

    dl = downloadsWith({
      [song.id]: makeDownload(song, {
        status: 'downloading',
        receivedBytes: 250,
        totalBytes: 1000,
      }),
    });
    rerender(<TrackDownloadButton track={song} />);
    fireEvent.press(getByLabelText('Downloading 25% - pause'));
    expect(dl.pause).toHaveBeenCalledWith(song.id);

    dl = downloadsWith({ [song.id]: makeDownload(song, { status: 'failed' }) });
    rerender(<TrackDownloadButton track={song} />);
    fireEvent.press(getByLabelText('Download failed - retry'));
    expect(dl.resume).toHaveBeenCalledWith(song.id);

    dl = downloadsWith({ [song.id]: makeDownload(song) });
    rerender(<TrackDownloadButton track={song} />);
    const alert = jest.spyOn(Alert, 'alert');
    fireEvent.press(getByLabelText('Downloaded - delete download'));
    expect(alert.mock.calls[0][0]).toBe('Delete "Reckoner"?');

    rerender(<TrackDownloadButton track={makeTrack({ source: 'local' })} />);
    expect(toJSON()).toBeNull();
  });

  it('MOB-COMP-024 a whole album: download the server songs, show progress, offer delete when all are saved', () => {
    const tracks = [song, later, makeTrack({ source: 'local' })];
    let dl = downloadsWith({});
    const alert = jest.spyOn(Alert, 'alert');
    const { getByLabelText, rerender, toJSON } = render(<DownloadAllButton tracks={tracks} />);
    fireEvent.press(getByLabelText('Download all'));
    expect(dl.enqueue).toHaveBeenCalledWith([song, later]);
    expect(alert).toHaveBeenCalledWith(
      'Added to downloads',
      '2 songs will be saved to Music/Sonare.',
      expect.any(Array),
    );

    downloadsWith({ [song.id]: makeDownload(song, { status: 'downloading' }) });
    rerender(<DownloadAllButton tracks={tracks} />);
    fireEvent.press(getByLabelText('Downloading, open Downloads'));
    expect(nav.navigate).toHaveBeenCalledWith('Downloads');

    dl = downloadsWith({
      [song.id]: makeDownload(song),
      [later.id]: makeDownload(later),
    });
    rerender(<DownloadAllButton tracks={tracks} />);
    fireEvent.press(getByLabelText('Delete downloads'));
    expect(alert).toHaveBeenLastCalledWith(
      'Delete 2 downloads?',
      'The file is deleted from the folder it was saved to.',
      expect.any(Array),
    );

    // Offline with nothing saved there is nothing to offer.
    downloadsWith({});
    useModeStore.setState({ mode: 'offline' });
    rerender(<DownloadAllButton tracks={tracks} />);
    expect(toJSON()).toBeNull();
  });

  it('MOB-COMP-047 downloading from the track menu, TrackDownloadButton, or DownloadAllButton does not prompt for music permission', () => {
    useLocalMusicStore.setState({ permission: 'denied' });
    const alert = jest.spyOn(Alert, 'alert');

    // 1. Track menu download
    const dl1 = downloadsWith({});
    const menuUtils = render(<TrackMenuHost />);
    act(() => useTrackMenuStore.getState().open(song));
    fireEvent.press(menuUtils.getByLabelText('Download'));
    expect(dl1.enqueue).toHaveBeenCalledWith([song]);
    expect(alert).not.toHaveBeenCalled();

    // 2. TrackDownloadButton
    const dl2 = downloadsWith({});
    const btnUtils = render(<TrackDownloadButton track={song} />);
    fireEvent.press(btnUtils.getByLabelText('Download'));
    expect(dl2.enqueue).toHaveBeenCalledWith([song]);
    expect(alert).not.toHaveBeenCalled();

    // 3. DownloadAllButton
    alert.mockClear();
    const dl3 = downloadsWith({});
    const tracks = [song, later];
    const allUtils = render(<DownloadAllButton tracks={tracks} />);
    fireEvent.press(allUtils.getByLabelText('Download all'));
    expect(dl3.enqueue).toHaveBeenCalledWith([song, later]);
    // Added to downloads alert shown with OK, but no music-permission alert
    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert).toHaveBeenCalledWith(
      'Added to downloads',
      '2 songs will be saved to Music/Sonare.',
      expect.any(Array),
    );
    // Pressing OK also does not trigger any music-permission prompt
    const okBtn = (Alert.alert as jest.Mock).mock.calls[0][2]?.[0];
    okBtn?.onPress?.();
    expect(alert).toHaveBeenCalledTimes(1);
  });
});
