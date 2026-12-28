import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { NowPlayingScreen } from '../src/screens/NowPlaying';
import { QueueScreen } from '../src/screens/Queue';
import { LyricsScreen } from '../src/screens/Lyrics';
import { EqualizerScreen } from '../src/screens/Equalizer';
import { DownloadsScreen } from '../src/screens/Downloads';
import { SettingsScreen } from '../src/screens/Settings';
import { SignInScreen } from '../src/screens/SignIn';
import { ModeSwitchScreen } from '../src/screens/ModeSwitch';
import { FoldersScreen } from '../src/screens/Folders';
import { ApiError, api } from '../src/data/api';
import { useAuthStore } from '../src/data/auth';
import { EQ_PRESET_GAINS, useSettingsStore } from '../src/data/settings';
import { useAudioStore } from '../src/store/audio';
import { useModeStore } from '../src/store/mode';
import { usePlayerStore } from '../src/store/player';
import { useSnackbarStore } from '../src/store/snackbar';
import { autoplay } from '../src/store/autoplay';
import { useDownloadsStore } from '../src/store/downloads';
import { useLibraryStore } from '../src/store/library';
import { useTrackMenuStore } from '../src/store/trackMenu';
import { useLyricsAvailabilityStore } from '../src/store/lyricsAvailability';
import { useDevicePrefsStore } from '../src/store/devicePrefs';
import { navigationRef } from '../src/data/accountGate';
import i18n from '../src/i18n';
import { alice, makeDownload, makePlaylist, makeTrack, nav, route, answerAccountPrompt } from '../test-utils';

jest.mock('@react-navigation/native', () => require('../test-utils').navigationMock());

const signIn = () => useAuthStore.setState({ status: 'signedIn', user: alice } as never);
const guest = () => useAuthStore.setState({ status: 'guest', user: null } as never);
const song = makeTrack({
  title: 'Nude',
  artist: 'Radiohead',
  album: 'In Rainbows',
  codec: 'opus',
  bitrateKbps: 160,
});
const next1 = makeTrack({ title: 'Next one' });
const next2 = makeTrack({ title: 'Next two', source: 'local' });

/** Press a button in the last Alert.alert call. */
const pressAlertButton = async (text: string) => {
  const calls = (Alert.alert as jest.Mock).mock.calls;
  const buttons = calls[calls.length - 1][2] as {
    text: string;
    onPress?: () => unknown;
  }[];
  await act(async () => {
    await buttons.find((b) => b.text === text)!.onPress?.();
  });
};

// Settings tests swap in a mock `update`; every test starts from the real store.
const initialSettings = useSettingsStore.getState();
const initialAudio = useAudioStore.getState();

beforeEach(() => {
  useSettingsStore.setState(initialSettings, true);
  useAudioStore.setState(initialAudio, true);
  jest.restoreAllMocks();
  jest.clearAllMocks();
  route.params = {};
  guest();
  useModeStore.setState({ mode: 'online' });
  usePlayerStore.setState({
    currentTrack: song,
    queue: [song, next1, next2],
    index: 0,
    isPlaying: true,
    positionMs: 60_000,
    durationMs: 240_000,
    buffering: false,
    error: null,
    shuffle: false,
    repeat: 'off',
    seekRequest: null,
  });
  useDownloadsStore.setState({ items: {}, ready: true });
  useLibraryStore.setState({ favouriteIds: {}, playlists: [] });
  useTrackMenuStore.setState({ track: null });
  useLyricsAvailabilityStore.setState({ status: {} });
  useDevicePrefsStore.setState({ lyricsScript: 'original', lyricsAutoScroll: true, seekStep: 10 });
  jest.spyOn(api, 'peaks').mockResolvedValue({ peaks: [1, 2, 3] } as never);
  // Now Playing asks for the current song's lyrics once so the Lyrics button knows its state.
  jest.spyOn(api, 'lyrics').mockResolvedValue({ synced: false, lines: [], offsetMs: 0 } as never);
});

describe('Now Playing', () => {
  it('MOB-NP-001 shows the song, where it plays from, its quality and the time left', () => {
    const { getByText } = render(<NowPlayingScreen />);
    expect(getByText('Nude')).toBeTruthy();
    expect(getByText('In Rainbows')).toBeTruthy();
    expect(getByText('NEEDS INTERNET')).toBeTruthy();
    expect(getByText(/160 kbps/)).toBeTruthy();
    expect(getByText('1:00')).toBeTruthy();
    expect(getByText('-3:00')).toBeTruthy();
  });

  it('MOB-NP-002 a downloaded song is shown as on this device', () => {
    useDownloadsStore.setState({ items: { [song.id]: makeDownload(song) } });
    const { getByText } = render(<NowPlayingScreen />);
    expect(getByText('ON THIS DEVICE')).toBeTruthy();
  });

  it('MOB-NP-003 transport buttons drive the player', () => {
    const { getByLabelText } = render(<NowPlayingScreen />);
    fireEvent.press(getByLabelText('Pause'));
    expect(usePlayerStore.getState().isPlaying).toBe(false);
    fireEvent.press(getByLabelText('Next track'));
    expect(usePlayerStore.getState().currentTrack?.id).toBe(next1.id);
    fireEvent.press(getByLabelText('Toggle shuffle'));
    expect(usePlayerStore.getState().shuffle).toBe(true);
    fireEvent.press(getByLabelText('Repeat off'));
    expect(usePlayerStore.getState().repeat).toBe('all');
  });

  it('MOB-NP-012 rewind and fast-forward jump by the step set in Settings, inside the song, and hide when it is Off', () => {
    const { getByLabelText, queryByLabelText, rerender } = render(<NowPlayingScreen />);
    fireEvent.press(getByLabelText('Forward 10 seconds'));
    expect(usePlayerStore.getState().seekRequest?.ms).toBe(70_000);
    fireEvent.press(getByLabelText('Back 10 seconds'));
    expect(usePlayerStore.getState().seekRequest?.ms).toBe(60_000);
    // Near the end, fast-forward stops a second short of it rather than skipping the song.
    act(() => usePlayerStore.setState({ positionMs: 235_000 }));
    act(() => useDevicePrefsStore.setState({ seekStep: 30 }));
    rerender(<NowPlayingScreen />);
    fireEvent.press(getByLabelText('Forward 30 seconds'));
    expect(usePlayerStore.getState().seekRequest?.ms).toBe(239_000);
    act(() => usePlayerStore.setState({ positionMs: 5_000 }));
    fireEvent.press(getByLabelText('Back 30 seconds'));
    expect(usePlayerStore.getState().seekRequest?.ms).toBe(0);
    act(() => useDevicePrefsStore.setState({ seekStep: 0 }));
    rerender(<NowPlayingScreen />);
    expect(queryByLabelText(/Back \d+ seconds/)).toBeNull();
    expect(queryByLabelText(/Forward \d+ seconds/)).toBeNull();
    expect(getByLabelText('Next track')).toBeTruthy();
  });

  it('MOB-NP-004 tapping the waveform seeks to that point', () => {
    const { getByLabelText } = render(<NowPlayingScreen />);
    const wave = getByLabelText('Seek');
    fireEvent(wave, 'layout', { nativeEvent: { layout: { width: 400 } } });
    fireEvent.press(wave, { nativeEvent: { locationX: 100 } });
    expect(usePlayerStore.getState().seekRequest?.ms).toBe(60_000);
  });

  it('MOB-NP-005 a guest hearting the song is asked to sign up; a signed-in user saves it', async () => {
    const navigate = jest.spyOn(navigationRef, 'navigate').mockImplementation(() => {});
    jest.spyOn(navigationRef, 'isReady').mockReturnValue(true);
    const toggle = jest.spyOn(useLibraryStore.getState(), 'toggleFavourite').mockResolvedValue();
    const { getByLabelText } = render(<NowPlayingScreen />);
    fireEvent.press(getByLabelText('Add to favourites'));
    answerAccountPrompt();
    expect(navigate).toHaveBeenCalledWith('SignIn', {
      reason: 'Create a free account to save songs you love.',
    });
    expect(toggle).not.toHaveBeenCalled();
    signIn();
    fireEvent.press(getByLabelText('Add to favourites'));
    expect(toggle).toHaveBeenCalledWith(song);
  });

  it('MOB-NP-006 playback errors are shown with Retry; lyrics, queue, equalizer and the song menu are one tap away', () => {
    usePlayerStore.setState({ error: 'Playback failed' });
    const { getByText, getByLabelText } = render(<NowPlayingScreen />);
    expect(getByText('Playback failed')).toBeTruthy();
    const before = usePlayerStore.getState().playId;
    fireEvent.press(getByLabelText('Retry'));
    expect(usePlayerStore.getState()).toMatchObject({ error: null, isPlaying: true, playId: before + 1 });
    fireEvent.press(getByLabelText('Lyrics'));
    fireEvent.press(getByLabelText('Queue'));
    fireEvent.press(getByLabelText('Equalizer'));
    expect(nav.navigate.mock.calls.map((c) => c[0])).toEqual(['Lyrics', 'Queue', 'Equalizer']);
    fireEvent.press(getByLabelText('More options'));
    expect(useTrackMenuStore.getState().track?.id).toBe(song.id);
  });

  it('MOB-NP-007 with nothing playing it says so and can be closed', () => {
    usePlayerStore.setState({ currentTrack: null });
    const { getByText, getByLabelText } = render(<NowPlayingScreen />);
    expect(getByText('Nothing playing')).toBeTruthy();
    fireEvent.press(getByLabelText('Close now playing'));
    expect(nav.goBack).toHaveBeenCalled();
  });

  it('MOB-NP-008 Up next lists the queue after this song, a tap jumps to it, and it hides at the end', () => {
    const { getByText, getByLabelText } = render(<NowPlayingScreen />);
    expect(getByText('Up next')).toBeTruthy();
    expect(getByText('Next one')).toBeTruthy();
    expect(getByText('Next two')).toBeTruthy();
    fireEvent.press(getByLabelText(`Play Next two by ${next2.artist}`));
    expect(usePlayerStore.getState().currentTrack?.id).toBe(next2.id);
  });

  it('MOB-NP-009 nothing comes after the last song, so Up next is hidden', () => {
    usePlayerStore.setState({ currentTrack: next2, index: 2 });
    const { queryByText } = render(<NowPlayingScreen />);
    expect(queryByText('Up next')).toBeNull();
  });

  it('MOB-NP-010 the Up next "Open queue" link opens the Queue screen', () => {
    const { getByLabelText } = render(<NowPlayingScreen />);
    fireEvent.press(getByLabelText('Open queue'));
    expect(nav.navigate).toHaveBeenCalledWith('Queue');
  });

  it('MOB-NP-011 a song whose lyrics cannot be found shows a disabled Lyrics button; while unknown it is enabled', async () => {
    jest.spyOn(api, 'lyrics').mockRejectedValue(new ApiError('Lyrics not found', 404));
    const { getByLabelText, findByLabelText, queryByLabelText } = render(<NowPlayingScreen />);
    // Nothing is known yet, so the button is still usable.
    expect(getByLabelText('Lyrics').props.disabled).toBeFalsy();
    const unavailable = await findByLabelText('Lyrics not available');
    expect(unavailable.props.disabled).toBe(true);
    expect(queryByLabelText('Lyrics')).toBeNull();
  });
});

describe('Queue', () => {
  it('MOB-Q-001 shows what is next, counts only songs on this phone, and plays a tapped song', () => {
    const { getByText, getByLabelText, queryByText } = render(<QueueScreen />);
    expect(getByText('ONLINE')).toBeTruthy();
    // "Next two" is a phone file: only songs on the phone are counted, not the ones that stream.
    expect(getByText(/· 1 on this phone/)).toBeTruthy();
    expect(queryByText(/from server/)).toBeNull();
    fireEvent.press(getByLabelText(`Next two by ${next2.artist}`));
    expect(usePlayerStore.getState().currentTrack?.id).toBe(next2.id);
  });

  it('MOB-Q-010 clearing the queue or removing a song can be undone', () => {
    const { getByText, getByLabelText } = render(<QueueScreen />);
    const before = usePlayerStore.getState().queue.map((t) => t.id);
    fireEvent.press(getByLabelText(`Remove ${next1.title} from the queue`));
    expect(usePlayerStore.getState().queue.map((t) => t.id)).not.toContain(next1.id);
    let snack = useSnackbarStore.getState().current!;
    expect(snack).toMatchObject({ title: `Removed "${next1.title}"`, action: { label: 'Undo' } });
    act(() => snack.action!.onPress());
    expect(usePlayerStore.getState().queue.map((t) => t.id)).toEqual(before);

    fireEvent.press(getByText('Clear queue'));
    snack = useSnackbarStore.getState().current!;
    expect(snack.title).toBe('Queue cleared');
    act(() => snack.action!.onPress());
    expect(usePlayerStore.getState().queue.map((t) => t.id)).toEqual(before);
  });

  it('MOB-Q-011 songs Autoplay added are labelled, with a switch to turn Autoplay off', async () => {
    const similar = makeTrack({ id: 'yt:similar', title: 'Similar song', artist: 'Someone' });
    jest.spyOn(api, 'relatedTracks').mockResolvedValue([similar]);
    useDevicePrefsStore.setState({ autoplaySimilar: true });
    await act(async () => {
      await autoplay.check();
    });
    const { getByText, getByLabelText } = render(<QueueScreen />);
    expect(getByText(/Autoplay · /)).toBeTruthy();
    expect(getByText('Adds similar songs when the queue runs low')).toBeTruthy();
    fireEvent(getByLabelText('Autoplay'), 'valueChange', false);
    expect(useDevicePrefsStore.getState().autoplaySimilar).toBe(false);
  });

  it('MOB-Q-002 "Clear queue" keeps only the current song; then it says the queue has ended', () => {
    const { getByText, queryByText } = render(<QueueScreen />);
    fireEvent.press(getByText('Clear queue'));
    expect(usePlayerStore.getState().queue.map((t) => t.id)).toEqual([song.id]);
    expect(getByText('End of queue')).toBeTruthy();
    expect(queryByText('Next one')).toBeNull();
  });

  it("MOB-Q-003 a song's × removes it from the queue", () => {
    const { getByLabelText } = render(<QueueScreen />);
    fireEvent.press(getByLabelText('Remove Next one from the queue'));
    expect(usePlayerStore.getState().queue.map((t) => t.id)).toEqual([song.id, next2.id]);
  });

  it('MOB-Q-007 a queued song moves with its handle (screen readers: increment / decrement)', () => {
    const { getByLabelText } = render(<QueueScreen />);
    fireEvent(getByLabelText('Reorder Next one'), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    expect(usePlayerStore.getState().queue.map((t) => t.id)).toEqual([song.id, next2.id, next1.id]);
    // It can't move above the song that's playing.
    fireEvent(getByLabelText('Reorder Next two'), 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
    expect(usePlayerStore.getState().queue.map((t) => t.id)).toEqual([song.id, next2.id, next1.id]);
  });

  const said = (title: string) => waitFor(() => expect(useSnackbarStore.getState().current?.title).toBe(title));

  it('MOB-Q-004 saving the queue creates a playlist with every queued song', async () => {
    signIn();
    const create = jest
      .spyOn(useLibraryStore.getState(), 'createPlaylist')
      .mockResolvedValue(makePlaylist({ id: 'sonare:q' }));
    jest.spyOn(useLibraryStore.getState(), 'reloadPlaylists').mockResolvedValue();
    const add = jest.spyOn(api, 'addToPlaylist').mockResolvedValue({ ok: true } as never);
    const { getByText } = render(<QueueScreen />);
    fireEvent.press(getByText('Save as playlist'));
    await said('Saved as "Queue 1"');
    expect(create).toHaveBeenCalledWith('Queue 1');
    expect(add).toHaveBeenCalledWith('sonare:q', [song, next1, next2]);
  });

  it('MOB-Q-008 saving the queue names it one past the highest "Queue N" already used', async () => {
    signIn();
    useLibraryStore.setState({
      playlists: [makePlaylist({ name: 'Queue 1' }), makePlaylist({ name: 'Queue 4' }), makePlaylist({ name: 'Gym' })],
    });
    const create = jest
      .spyOn(useLibraryStore.getState(), 'createPlaylist')
      .mockResolvedValue(makePlaylist({ id: 'sonare:q2', name: 'Queue 5' }));
    jest.spyOn(useLibraryStore.getState(), 'reloadPlaylists').mockResolvedValue();
    jest.spyOn(api, 'addToPlaylist').mockResolvedValue({ ok: true } as never);
    const { getByText } = render(<QueueScreen />);
    fireEvent.press(getByText('Save as playlist'));
    await said('Saved as "Queue 5"');
    expect(create).toHaveBeenCalledWith('Queue 5');
  });

  it('MOB-Q-012 in Hindi the saved queue is named "क़तार N"; English "Queue N" names are not counted', async () => {
    signIn();
    useLibraryStore.setState({
      playlists: [makePlaylist({ name: 'Queue 4' }), makePlaylist({ name: 'क़तार 1' })],
    });
    const create = jest
      .spyOn(useLibraryStore.getState(), 'createPlaylist')
      .mockResolvedValue(makePlaylist({ id: 'sonare:q3', name: 'क़तार 2' }));
    jest.spyOn(useLibraryStore.getState(), 'reloadPlaylists').mockResolvedValue();
    jest.spyOn(api, 'addToPlaylist').mockResolvedValue({ ok: true } as never);
    await act(() => i18n.changeLanguage('hi'));
    try {
      const { getByText } = render(<QueueScreen />);
      fireEvent.press(getByText('प्लेलिस्ट के रूप में सेव करें'));
      await said('"क़तार 2" नाम से सेव किया गया');
      expect(create).toHaveBeenCalledWith('क़तार 2');
    } finally {
      await act(() => i18n.changeLanguage('en'));
    }
  });

  it('MOB-Q-005 a failed save says why; shuffle and repeat work from here', async () => {
    signIn();
    jest.spyOn(useLibraryStore.getState(), 'reloadPlaylists').mockResolvedValue();
    jest.spyOn(useLibraryStore.getState(), 'createPlaylist').mockRejectedValue(new Error('Server is busy'));
    const { getByText, getByLabelText } = render(<QueueScreen />);
    fireEvent.press(getByText('Save as playlist'));
    await said('Server is busy');
    fireEvent.press(getByLabelText('Shuffle queue'));
    fireEvent.press(getByLabelText('Repeat: off'));
    expect(usePlayerStore.getState()).toMatchObject({
      shuffle: true,
      repeat: 'all',
    });
  });

  it('MOB-Q-006 an empty queue says so', () => {
    usePlayerStore.setState({ currentTrack: null, queue: [] });
    const { getByText } = render(<QueueScreen />);
    expect(getByText('Queue is empty')).toBeTruthy();
  });

  it('MOB-Q-009 10 or more upcoming songs all render in the queue list', () => {
    const upcoming = Array.from({ length: 12 }, (_, i) =>
      makeTrack({ id: `track-${i + 1}`, title: `Upcoming Song ${i + 1}` }),
    );
    usePlayerStore.setState({
      currentTrack: song,
      queue: [song, ...upcoming],
      index: 0,
    });
    const { getByText } = render(<QueueScreen />);
    upcoming.forEach((t) => {
      expect(getByText(t.title)).toBeTruthy();
    });
  });
});

describe('Lyrics', () => {
  const lines = [
    { atMs: 0, text: 'First line' },
    { atMs: 50_000, text: 'Second line' },
    { atMs: 90_000, text: 'Third line' },
  ];

  it('MOB-LYR-001 highlights the line being sung and taps jump to a line', async () => {
    jest.spyOn(api, 'lyrics').mockResolvedValue({
      synced: true,
      lines,
      offsetMs: 0,
      provider: 'lrclib',
    } as never);
    const { findByText, getByText, getAllByText } = render(<LyricsScreen />);
    expect(await findByText('Second line')).toBeTruthy();
    expect(getAllByText('Synced').length).toBeGreaterThanOrEqual(1);
    expect(getByText('Second line').props.className).toContain('text-t1');
    expect(getByText('First line').props.className).toContain('text-t3');
    fireEvent.press(getByText('Third line'));
    expect(usePlayerStore.getState().seekRequest?.ms).toBe(90_000);
  });

  it('MOB-LYR-002 the offset shifts which line is current and where taps land', async () => {
    jest.spyOn(api, 'lyrics').mockResolvedValue({
      synced: true,
      lines,
      // Like the desktop app: positive shows each line later.
      offsetMs: 15_000,
      provider: 'lrclib',
    } as never);
    const { findByText, getByText } = render(<LyricsScreen />);
    await findByText('Second line');
    // 60 s - 15 s = 45 s: still on the first line.
    expect(getByText('First line').props.className).toContain('text-t1');
    fireEvent.press(getByText('Second line'));
    expect(usePlayerStore.getState().seekRequest?.ms).toBe(65_000);
  });

  it('MOB-LYR-003 plain text view shows the words without timing', async () => {
    jest.spyOn(api, 'lyrics').mockResolvedValue({
      synced: true,
      lines,
      offsetMs: 0,
      provider: 'lrclib',
    } as never);
    const { findByText, getByText } = render(<LyricsScreen />);
    fireEvent.press(await findByText('Plain text'));
    expect(getByText('First line\nSecond line\nThird line')).toBeTruthy();
  });

  it('MOB-LYR-004 no lyrics, or a local file, says none were found without asking the server for local files', async () => {
    const lyrics = jest.spyOn(api, 'lyrics').mockRejectedValue(new Error('Lyrics not found'));
    const { findByText, unmount } = render(<LyricsScreen />);
    expect(await findByText('No lyrics found for this song.')).toBeTruthy();
    unmount();
    lyrics.mockClear();
    usePlayerStore.setState({
      currentTrack: makeTrack({ id: 'local:f', source: 'local' }),
    });
    const local = render(<LyricsScreen />);
    expect(await local.findByText('No lyrics found for this song.')).toBeTruthy();
    expect(lyrics).not.toHaveBeenCalled();
  });

  it('MOB-LYR-005 LRCLIB down shows the reason and a retry, not "No lyrics found"', async () => {
    const message = "The lyrics service isn't responding. Try again in a moment.";
    const lyrics = jest
      .spyOn(api, 'lyrics')
      .mockRejectedValueOnce(new ApiError(message, 502, 'LYRICS_UNAVAILABLE'))
      .mockResolvedValueOnce({
        synced: false,
        lines: [],
        plain: 'Back again',
        offsetMs: 0,
        provider: 'lrclib',
      } as never);
    const { findByText, queryByText, getByText } = render(<LyricsScreen />);
    expect(await findByText(message)).toBeTruthy();
    expect(queryByText('No lyrics found for this song.')).toBeNull();
    fireEvent.press(getByText('Try again'));
    expect(await findByText('Back again')).toBeTruthy();
    expect(lyrics).toHaveBeenCalledTimes(2);
  });

  it('MOB-LYR-006 "Earlier" and "Later" move the timing at once and save once after the taps stop', async () => {
    useAuthStore.setState({ status: 'signedIn', user: alice } as never);
    jest.spyOn(api, 'lyrics').mockResolvedValue({ synced: true, lines, offsetMs: 0, provider: 'lrclib' } as never);
    const save = jest.spyOn(api, 'updateLyricsOffset').mockResolvedValue({ ok: true });
    const { findByText, getByText } = render(<LyricsScreen />);
    expect(await findByText('Timing 0.00s')).toBeTruthy();
    fireEvent.press(getByText('Later'));
    fireEvent.press(getByText('Later'));
    // The label moves on every tap...
    expect(getByText('Timing +0.50s')).toBeTruthy();
    // ...but the save waits for the taps to stop, so only one request goes out.
    expect(save).not.toHaveBeenCalled();
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1), { timeout: 2000 });
    expect(save).toHaveBeenLastCalledWith(song.id, 500);
    fireEvent.press(getByText('Earlier'));
    expect(getByText('Timing +0.25s')).toBeTruthy();
    await waitFor(() => expect(save).toHaveBeenLastCalledWith(song.id, 250), { timeout: 2000 });
  });

  it('MOB-LYR-007 lyrics are read-only: there is no Edit control and no way to replace the words', async () => {
    useAuthStore.setState({ status: 'signedIn', user: alice } as never);
    jest.spyOn(api, 'lyrics').mockResolvedValue({ synced: true, lines, offsetMs: 0, provider: 'lrclib' } as never);
    const { findByText, queryByText, queryByLabelText } = render(<LyricsScreen />);
    expect(await findByText('Second line')).toBeTruthy();
    expect(queryByText('Edit')).toBeNull();
    expect(queryByText('Add lyrics')).toBeNull();
    expect(queryByLabelText('Lyrics text')).toBeNull();
  });

  it('MOB-LYR-008 synced lyrics have an Auto-scroll switch, on by default, remembered on the phone', async () => {
    jest.spyOn(api, 'lyrics').mockResolvedValue({ synced: true, lines, offsetMs: 0, provider: 'lrclib' } as never);
    const { findByText, getByLabelText } = render(<LyricsScreen />);
    await findByText('Second line');
    const before = getByLabelText('Auto-scroll');
    expect(before.props.accessibilityState.checked).toBe(true);
    fireEvent.press(before);
    expect(useDevicePrefsStore.getState().lyricsAutoScroll).toBe(false);
    expect(getByLabelText('Auto-scroll').props.accessibilityState.checked).toBe(false);
  });

  it('MOB-LYR-009 a timing change still waiting when the screen closes is saved', async () => {
    useAuthStore.setState({ status: 'signedIn', user: alice } as never);
    jest.spyOn(api, 'lyrics').mockResolvedValue({ synced: true, lines, offsetMs: 0, provider: 'lrclib' } as never);
    const save = jest.spyOn(api, 'updateLyricsOffset').mockResolvedValue({ ok: true });
    const { findByText, getByText, unmount } = render(<LyricsScreen />);
    expect(await findByText('Timing 0.00s')).toBeTruthy();
    fireEvent.press(getByText('Later'));
    expect(save).not.toHaveBeenCalled();
    unmount();
    await waitFor(() => expect(save).toHaveBeenCalledWith(song.id, 250));
  });
});

describe('Equalizer', () => {
  const selected = (el: { props: { className?: string } }) => (el.props.className ?? '').includes('text-acc');

  it('MOB-EQ-001 presets and switches respond to taps', () => {
    const { getByText, getByLabelText } = render(<EqualizerScreen />);
    expect(selected(getByText('Sonare'))).toBe(true);
    fireEvent.press(getByText('Bass'));
    expect(selected(getByText('Bass'))).toBe(true);
    expect(selected(getByText('Sonare'))).toBe(false);
    expect(getByLabelText('Gapless playback').props.accessibilityState.checked).toBe(true);
    fireEvent.press(getByLabelText('Gapless playback'));
    expect(getByLabelText('Gapless playback').props.accessibilityState.checked).toBe(false);
  });

  it('MOB-EQ-002 a chosen preset is still selected when the screen is opened again', () => {
    const first = render(<EqualizerScreen />);
    fireEvent.press(first.getByText('Bass'));
    first.unmount();
    const again = render(<EqualizerScreen />);
    expect(selected(again.getByText('Bass'))).toBe(true);
  });

  const adjust = (el: Parameters<typeof fireEvent>[0], actionName: 'increment' | 'decrement', times = 1) => {
    for (let i = 0; i < times; i++) fireEvent(el, 'accessibilityAction', { nativeEvent: { actionName } });
  };

  it('MOB-EQ-003 moving a band starts a Custom curve from the preset and shows its level', () => {
    const { getByText, getByLabelText } = render(<EqualizerScreen />);
    // Sonare has +2 dB at 1 kHz; one step is 0.5 dB.
    expect(getByLabelText('1k Hz band').props.accessibilityValue).toEqual({ text: '+2 dB' });
    adjust(getByLabelText('1k Hz band'), 'increment');
    expect(selected(getByText('Custom'))).toBe(true);
    expect(selected(getByText('Sonare'))).toBe(false);
    expect(getByText('+2.5')).toBeTruthy();
    const expected = [...EQ_PRESET_GAINS.Sonare];
    expected[4] = 2.5;
    expect(useAudioStore.getState().customGains).toEqual(expected);
    // Picking a preset again replaces the hand-made curve on screen.
    fireEvent.press(getByText('Flat'));
    expect(getByLabelText('1k Hz band').props.accessibilityValue).toEqual({ text: '0 dB' });
  });

  it('MOB-EQ-004 bands stop at ±12 dB', () => {
    const { getByLabelText } = render(<EqualizerScreen />);
    adjust(getByLabelText('32 Hz band'), 'increment', 40);
    expect(getByLabelText('32 Hz band').props.accessibilityValue).toEqual({ text: '+12 dB' });
    adjust(getByLabelText('32 Hz band'), 'decrement', 80);
    expect(getByLabelText('32 Hz band').props.accessibilityValue).toEqual({ text: '−12 dB' });
  });

  it('MOB-EQ-005 bass boost and virtualizer adjust and show their amount', () => {
    const { getByLabelText, getByText } = render(<EqualizerScreen />);
    adjust(getByLabelText('Bass boost'), 'increment', 3);
    adjust(getByLabelText('Virtualizer'), 'increment', 2);
    expect(useAudioStore.getState()).toMatchObject({ bassBoost: 3, virtualizer: 2 });
    expect(getByText('3%')).toBeTruthy();
    expect(getByLabelText('Virtualizer').props.accessibilityValue).toEqual({ text: '2%' });
  });

  it('MOB-EQ-006 speed, crossfade and normalization change what the player gets', () => {
    const { getByText, getByLabelText } = render(<EqualizerScreen />);
    adjust(getByLabelText('Playback speed'), 'increment', 10); // 1.0 -> 1.5
    fireEvent.press(getByLabelText('Crossfade'));
    fireEvent.press(getByLabelText('Volume normalization'));
    expect(useAudioStore.getState()).toMatchObject({ speed: 1.5, crossfade: true });
    // On by default (Rajan's defaults for both apps), so the press turns it off.
    expect(useSettingsStore.getState().normalization).toBe(false);
    expect(getByLabelText('Playback speed').props.accessibilityValue).toEqual({ text: '1.5×' });
    // With crossfade on, gapless keeps albums seamless.
    expect(getByText('No crossfade between tracks of one album')).toBeTruthy();
  });

  it('MOB-EQ-007 switching the equalizer off freezes the effects but not speed or transitions', () => {
    const { getByLabelText } = render(<EqualizerScreen />);
    fireEvent.press(getByLabelText('Equalizer enabled'));
    expect(useAudioStore.getState().enabled).toBe(false);
    for (const label of ['1k Hz band', 'Bass boost', 'Virtualizer']) {
      expect(getByLabelText(label).props.accessibilityState.disabled).toBe(true);
    }
    adjust(getByLabelText('Bass boost'), 'increment');
    expect(useAudioStore.getState().bassBoost).toBe(0);
    // Normalization is one of the frozen effects: it stays at its default (on).
    fireEvent.press(getByLabelText('Volume normalization'));
    expect(useSettingsStore.getState().normalization).toBe(true);
    adjust(getByLabelText('Playback speed'), 'increment', 5); // 1.0 -> 1.25
    fireEvent.press(getByLabelText('Crossfade'));
    expect(useAudioStore.getState()).toMatchObject({ speed: 1.25, crossfade: true });
  });
});

describe('Downloads', () => {
  const d = (title: string, over: Parameters<typeof makeDownload>[1]) => makeDownload(makeTrack({ title }), over);

  it('MOB-DL-S-001 with nothing downloaded it says so', () => {
    const { getByText } = render(<DownloadsScreen />);
    expect(getByText('No downloads yet')).toBeTruthy();
  });

  it('MOB-DL-S-002 shows progress for running downloads and lets them be paused, resumed or retried', () => {
    const pause = jest.fn(async () => {});
    const resume = jest.fn();
    const items = {
      a: d('Going', {
        status: 'downloading',
        receivedBytes: 1_500_000,
        totalBytes: 3_000_000,
      }),
      b: d('Held', {
        status: 'paused',
        receivedBytes: 2_000_000,
        totalBytes: 0,
      }),
      c: d('Broken', {
        status: 'failed',
        error: 'Only a video stream is available',
      }),
    };
    useDownloadsStore.setState({ items, pause, resume } as never);
    const { getByText, getByLabelText } = render(<DownloadsScreen />);
    expect(getByText('1.5 MB of 3.0 MB · 50%')).toBeTruthy();
    fireEvent.press(getByLabelText('Pause Going'));
    expect(pause).toHaveBeenCalledWith(items.a.id);
    fireEvent.press(getByLabelText('Resume Held'));
    fireEvent.press(getByLabelText('Retry Broken'));
    expect(resume.mock.calls.map((c) => c[0])).toEqual([items.b.id, items.c.id]);
  });

  it('MOB-DL-S-003 finished songs play as a queue of downloads; a moved file is marked', () => {
    const items = { a: d('Kept', {}), b: d('Moved', { missing: true }) };
    useDownloadsStore.setState({ items });
    const { getByText } = render(<DownloadsScreen />);
    expect(getByText('File moved or deleted outside Sonare')).toBeTruthy();
    fireEvent.press(getByText('Kept'));
    expect(usePlayerStore.getState().currentTrack?.id).toBe(items.a.id);
  });

  it('MOB-DL-S-004 deleting asks first and deletes the file; a moved file is only taken off the list', async () => {
    const remove = jest.fn(async () => ({
      fileDeleted: false,
      reason: 'The file is no longer there',
    }));
    const items = { a: d('Old song', {}) };
    useDownloadsStore.setState({ items, remove } as never);
    const alert = jest.spyOn(Alert, 'alert');
    const { getByLabelText } = render(<DownloadsScreen />);
    fireEvent.press(getByLabelText('Delete Old song'));
    expect(alert).toHaveBeenCalledWith(
      'Delete "Old song"?',
      'The file is deleted from the folder it was saved to.',
      expect.any(Array),
    );
    expect(remove).not.toHaveBeenCalled();
    await pressAlertButton('Delete');
    expect(remove).toHaveBeenCalledWith(items.a.id);
    expect(useSnackbarStore.getState().current).toMatchObject({
      title: 'Removed from downloads',
      subtitle: 'The file is no longer there, so it was only removed from the list.',
    });
  });

  it('MOB-DL-S-005 "Delete all" removes every finished download after asking', async () => {
    const remove = jest.fn(async () => ({ fileDeleted: true }));
    const items = {
      a: d('One', {}),
      b: d('Two', {}),
      c: d('Running', { status: 'downloading' }),
    };
    useDownloadsStore.setState({ items, remove } as never);
    const alert = jest.spyOn(Alert, 'alert');
    const { getByLabelText } = render(<DownloadsScreen />);
    fireEvent.press(getByLabelText('Delete all downloads'));
    expect(alert.mock.calls[0][0]).toBe('Delete 2 downloads?');
    await pressAlertButton('Delete');
    expect((remove.mock.calls as any[]).map((c) => c[0]).sort()).toEqual([items.a.id, items.b.id].sort());
  });
});

describe('Settings', () => {
  it('MOB-SET-S-001 a guest is offered sign-in and sign-up', () => {
    const { getByText } = render(<SettingsScreen />);
    expect(getByText('Listening as a guest')).toBeTruthy();
    fireEvent.press(getByText('Create account'));
    expect(nav.navigate).toHaveBeenCalledWith('SignIn', { mode: 'signup' });
  });

  it('MOB-SET-S-002 signing out asks first', async () => {
    signIn();
    const signOut = jest.fn(async () => {});
    useAuthStore.setState({ signOut } as never);
    const alert = jest.spyOn(Alert, 'alert');
    const { getByText, getByLabelText } = render(<SettingsScreen />);
    expect(getByText('Alice Walker')).toBeTruthy();
    expect(getByText('alice@sonare.test')).toBeTruthy();
    fireEvent.press(getByLabelText('Sign out'));
    expect(alert.mock.calls[0][0]).toBe('Sign out?');
    expect(signOut).not.toHaveBeenCalled();
    await pressAlertButton('Sign out');
    expect(signOut).toHaveBeenCalled();
  });

  it('MOB-SET-S-003 the download format changes the quality description and is saved', () => {
    const update = jest.fn();
    useSettingsStore.setState({
      downloadFormat: 'opus',
      downloadQuality: 'high',
      update,
    } as never);
    const { getByText, rerender } = render(<SettingsScreen />);
    expect(getByText('Opus (.opus)')).toBeTruthy();
    expect(getByText('Low ≈ 60 kbps · Normal ≈ 75 kbps · High ≈ 150 kbps')).toBeTruthy();
    fireEvent.press(getByText('AAC (.m4a)'));
    expect(update).toHaveBeenCalledWith({ downloadFormat: 'm4a' });
    useSettingsStore.setState({ downloadFormat: 'm4a' });
    rerender(<SettingsScreen />);
    expect(getByText('Low ≈ 50 kbps · Normal and High = 128 kbps (AAC has two steps)')).toBeTruthy();
  });

  it('MOB-SET-S-007 streaming quality is picked in Playback and saved', () => {
    const update = jest.fn();
    useSettingsStore.setState({ streamQuality: 'high', update } as never);
    const { getByText, getAllByText } = render(<SettingsScreen />);
    expect(getByText('Streaming quality')).toBeTruthy();
    // The first Low/Normal/High is streaming's; the download quality has its own.
    fireEvent.press(getAllByText('Low')[0]);
    expect(update).toHaveBeenCalledWith({ streamQuality: 'low' });
  });

  it('MOB-SET-S-004 the download location can be changed or reset', async () => {
    const chooseLocation = jest.fn(async () => true);
    const resetLocation = jest.fn(async () => {});
    useDownloadsStore.setState({
      location: {
        label: 'SD card/Songs',
        treeUri: 'content://tree/sd',
      } as never,
      chooseLocation,
      resetLocation,
    } as never);
    const alert = jest.spyOn(Alert, 'alert');
    const { getByLabelText } = render(<SettingsScreen />);
    fireEvent.press(getByLabelText('Download location'));
    expect(alert.mock.calls[0].slice(0, 2)).toEqual([
      'Download location',
      'New downloads are saved to SD card/Songs. Songs already downloaded stay where they are.',
    ]);
    await pressAlertButton('Choose folder');
    expect(chooseLocation).toHaveBeenCalled();
    fireEvent.press(getByLabelText('Download location'));
    await pressAlertButton('Use Music/Sonare');
    expect(resetLocation).toHaveBeenCalled();
  });

  it('MOB-SET-S-005 a folder that cannot be used is reported', async () => {
    useDownloadsStore.setState({
      chooseLocation: jest.fn(async () => {
        throw new Error('No write access');
      }),
    } as never);
    const { getByLabelText } = render(<SettingsScreen />);
    fireEvent.press(getByLabelText('Download location'));
    await pressAlertButton('Choose folder');
    expect(useSnackbarStore.getState().current?.title).toBe('Could not change the folder');
  });

  it('MOB-SET-S-006 an unverified account enters the emailed code or sends a new one; verified accounts see no prompt', async () => {
    const resendVerification = jest.fn(async () => {});
    const verifyEmailCode = jest.fn(async (code: string) => {
      if (code !== '123456') throw new Error("That code isn't right.");
      useAuthStore.setState({ user: { ...alice, emailVerified: true } } as never);
    });
    useAuthStore.setState({
      status: 'signedIn',
      user: { ...alice, emailVerified: false },
      resendVerification,
      verifyEmailCode,
    } as never);
    const { getByText, getByLabelText, findByText, queryByText } = render(<SettingsScreen />);
    expect(getByText('Email not verified')).toBeTruthy();
    await act(async () => fireEvent.press(getByLabelText('Send a new code')));
    expect(resendVerification).toHaveBeenCalledTimes(1);
    expect(await findByText(/A new code is on its way to alice@sonare.test/)).toBeTruthy();

    fireEvent.changeText(getByLabelText('Verification code'), '654321');
    await act(async () => fireEvent.press(getByText('Verify')));
    expect(await findByText("That code isn't right.")).toBeTruthy();
    fireEvent.changeText(getByLabelText('Verification code'), '123 456');
    await act(async () => fireEvent.press(getByText('Verify')));
    expect(verifyEmailCode).toHaveBeenLastCalledWith('123456');
    expect(useSnackbarStore.getState().current).toMatchObject({
      title: 'Email verified',
      subtitle: 'alice@sonare.test is verified.',
    });
    expect(queryByText('Email not verified')).toBeNull();
  });
});

describe('Sign in', () => {
  it('MOB-SIGNIN-001 checks the form before sending anything', () => {
    const signInFn = jest.fn();
    useAuthStore.setState({ signIn: signInFn } as never);
    const { getByLabelText, getByText } = render(<SignInScreen />);
    fireEvent.changeText(getByLabelText('Email'), 'not-an-email');
    fireEvent.press(getByLabelText('Sign in'));
    expect(getByText('Enter a valid email address')).toBeTruthy();
    fireEvent.changeText(getByLabelText('Email'), 'alice@sonare.test');
    fireEvent.press(getByLabelText('Sign in'));
    expect(getByText('Enter your password')).toBeTruthy();
    expect(signInFn).not.toHaveBeenCalled();
  });

  it('MOB-SIGNIN-002 signs in with a normalised email and goes back', async () => {
    const signInFn = jest.fn(async () => {});
    useAuthStore.setState({ signIn: signInFn } as never);
    const { getByLabelText } = render(<SignInScreen />);
    fireEvent.changeText(getByLabelText('Email'), '  Alice@Sonare.TEST ');
    fireEvent.changeText(getByLabelText('Password'), 'hunter22');
    await act(async () => fireEvent.press(getByLabelText('Sign in')));
    expect(signInFn).toHaveBeenCalledWith('alice@sonare.test', 'hunter22');
    expect(nav.goBack).toHaveBeenCalled();
  });

  it('MOB-SIGNIN-003 a gate visit opens on sign-up, needs a name and 8+ character password', async () => {
    route.params = { reason: 'Create a free account to save songs you love.' };
    const signUpFn = jest.fn(async () => {});
    useAuthStore.setState({ signUp: signUpFn } as never);
    const { getByText, getByLabelText } = render(<SignInScreen />);
    expect(getByText('Create your account')).toBeTruthy();
    expect(getByText('Create a free account to save songs you love.')).toBeTruthy();
    fireEvent.changeText(getByLabelText('Email'), 'nova@sonare.test');
    fireEvent.changeText(getByLabelText('Password'), 'short');
    fireEvent.press(getByLabelText('Create account'));
    expect(getByText('Tell us what to call you')).toBeTruthy();
    fireEvent.changeText(getByLabelText('Your name'), 'Nova');
    fireEvent.press(getByLabelText('Create account'));
    expect(getByText('Use at least 8 characters for your password')).toBeTruthy();
    fireEvent.changeText(getByLabelText('Password'), 'longenough');
    await act(async () => fireEvent.press(getByLabelText('Create account')));
    expect(signUpFn).toHaveBeenCalledWith('nova@sonare.test', 'longenough', 'Nova');
  });

  it('MOB-SIGNIN-004 server and network failures are shown plainly', async () => {
    const signInFn = jest
      .fn()
      .mockRejectedValueOnce(new Error('Wrong email or password'))
      .mockRejectedValueOnce(new Error('Network request failed'));
    useAuthStore.setState({ signIn: signInFn } as never);
    const { getByLabelText, findByText } = render(<SignInScreen />);
    fireEvent.changeText(getByLabelText('Email'), 'a@b.co');
    fireEvent.changeText(getByLabelText('Password'), 'x');
    await act(async () => fireEvent.press(getByLabelText('Sign in')));
    expect(await findByText('Wrong email or password')).toBeTruthy();
    await act(async () => fireEvent.press(getByLabelText('Sign in')));
    expect(await findByText("Can't reach the Sonare server")).toBeTruthy();
    expect(nav.goBack).not.toHaveBeenCalled();
  });

  it('MOB-SIGNIN-005 "keep listening" leaves without an account', () => {
    const { getByLabelText, getByText } = render(<SignInScreen />);
    fireEvent.press(getByText('Create an account'));
    expect(getByText('Create your account')).toBeTruthy();
    fireEvent.press(getByLabelText('Keep listening without an account'));
    expect(nav.goBack).toHaveBeenCalled();
  });

  it('MOB-SIGNIN-006 "Forgot password?" emails a code, checks it, sets the new password and fills in sign-in', async () => {
    const requestPasswordReset = jest.fn(async () => {});
    const verifyResetCode = jest.fn(async () => 'reset-token-1');
    const resetPassword = jest.fn(async () => {});
    const signInFn = jest.fn();
    useAuthStore.setState({ requestPasswordReset, verifyResetCode, resetPassword, signIn: signInFn } as never);
    const { getByText, getByLabelText, queryByLabelText, findByText } = render(<SignInScreen />);
    fireEvent.press(getByText('Forgot password?'));
    expect(getByText('Reset your password')).toBeTruthy();
    expect(queryByLabelText('Password')).toBeNull();
    fireEvent.changeText(getByLabelText('Email'), 'nope');
    fireEvent.press(getByLabelText('Send code'));
    expect(getByText('Enter a valid email address')).toBeTruthy();
    fireEvent.changeText(getByLabelText('Email'), ' Alice@Sonare.test ');
    await act(async () => fireEvent.press(getByLabelText('Send code')));
    expect(requestPasswordReset).toHaveBeenCalledWith('alice@sonare.test');
    expect(await findByText(/If an account exists for alice@sonare.test, a 6-digit code is on its way/)).toBeTruthy();

    fireEvent.changeText(getByLabelText('Reset code'), '123 456');
    await act(async () => fireEvent.press(getByLabelText('Check code')));
    expect(verifyResetCode).toHaveBeenCalledWith('alice@sonare.test', '123456');

    fireEvent.changeText(getByLabelText('New password'), 'brandnew1');
    fireEvent.changeText(getByLabelText('Repeat new password'), 'brandnew2');
    fireEvent.press(getByLabelText('Set new password'));
    expect(getByText("The passwords don't match")).toBeTruthy();
    fireEvent.changeText(getByLabelText('Repeat new password'), 'brandnew1');
    await act(async () => fireEvent.press(getByLabelText('Set new password')));
    expect(resetPassword).toHaveBeenCalledWith('reset-token-1', 'brandnew1');

    expect(await findByText('Password changed. Sign in with your new password.')).toBeTruthy();
    expect(getByLabelText('Email').props.value).toBe('alice@sonare.test');
    expect(getByLabelText('Password')).toBeTruthy();
    expect(signInFn).not.toHaveBeenCalled();
    expect(nav.goBack).not.toHaveBeenCalled();
  });

  it('MOB-SIGNIN-007 a wrong code or a failed request shows why, and "Back to sign in" returns to the form', async () => {
    useAuthStore.setState({
      requestPasswordReset: jest.fn(async () => {}),
      verifyResetCode: jest.fn(async () => {
        throw new Error("That code isn't right. Check the email and try again.");
      }),
    } as never);
    const { getByText, getByLabelText, findByText, queryByText } = render(<SignInScreen />);
    fireEvent.press(getByText('Forgot password?'));
    fireEvent.changeText(getByLabelText('Email'), 'alice@sonare.test');
    await act(async () => fireEvent.press(getByLabelText('Send code')));
    fireEvent.changeText(getByLabelText('Reset code'), '000000');
    await act(async () => fireEvent.press(getByLabelText('Check code')));
    expect(await findByText("That code isn't right. Check the email and try again.")).toBeTruthy();
    fireEvent.press(getByText('Back to sign in'));
    expect(queryByText("That code isn't right. Check the email and try again.")).toBeNull();
    expect(getByLabelText('Password')).toBeTruthy();
  });
});

describe('Verifying a new account', () => {
  it('MOB-SIGNIN-008 after signing up, the emailed code can be entered before going back, or skipped', async () => {
    const verifyEmailCode = jest.fn(async () => {});
    useAuthStore.setState({
      signUp: jest.fn(async () => {
        useAuthStore.setState({ status: 'signedIn', user: { ...alice, emailVerified: false } } as never);
      }),
      verifyEmailCode,
    } as never);
    route.params = { mode: 'signup' };
    const first = render(<SignInScreen />);
    fireEvent.changeText(first.getByLabelText('Your name'), 'Alice');
    fireEvent.changeText(first.getByLabelText('Email'), 'alice@sonare.test');
    fireEvent.changeText(first.getByLabelText('Password'), 'longpass1');
    await act(async () => fireEvent.press(first.getByLabelText('Create account')));
    expect(await first.findByText('Verify your email')).toBeTruthy();
    expect(nav.goBack).not.toHaveBeenCalled();
    fireEvent.changeText(first.getByLabelText('Verification code'), '123456');
    await act(async () => fireEvent.press(first.getByText('Verify')));
    expect(verifyEmailCode).toHaveBeenCalledWith('123456');
    expect(nav.goBack).toHaveBeenCalledTimes(1);
    first.unmount();

    nav.goBack.mockClear();
    const second = render(<SignInScreen />);
    fireEvent.changeText(second.getByLabelText('Your name'), 'Alice');
    fireEvent.changeText(second.getByLabelText('Email'), 'alice@sonare.test');
    fireEvent.changeText(second.getByLabelText('Password'), 'longpass1');
    await act(async () => fireEvent.press(second.getByLabelText('Create account')));
    fireEvent.press(await second.findByLabelText('Skip for now'));
    expect(nav.goBack).toHaveBeenCalledTimes(1);
    route.params = {};
  });
});

describe('Mode switch', () => {
  it('MOB-MODE-001 confirming switches to Offline Mode and goes back', () => {
    route.params = { targetMode: 'offline' };
    const { getByText } = render(<ModeSwitchScreen />);
    expect(getByText('Switch to Offline Mode?')).toBeTruthy();
    fireEvent.press(getByText('Go offline'));
    expect(useModeStore.getState().mode).toBe('offline');
  });

  it('MOB-MODE-002 cancelling keeps the current mode', () => {
    route.params = { targetMode: 'offline' };
    const { getByText } = render(<ModeSwitchScreen />);
    fireEvent.press(getByText('Cancel'));
    expect(nav.goBack).toHaveBeenCalled();
    expect(useModeStore.getState().mode).toBe('online');
  });

  it('MOB-MODE-003 "stay offline automatically" starts off, and turning it on is remembered', () => {
    route.params = { targetMode: 'offline' };
    const first = render(<ModeSwitchScreen />);
    expect(first.getByLabelText('Stay offline automatically').props.accessibilityState.checked).toBe(false);
    fireEvent.press(first.getByLabelText('Stay offline automatically'));
    fireEvent.press(first.getByText('Go offline'));
    first.unmount();
    const again = render(<ModeSwitchScreen />);
    expect(again.getByLabelText('Stay offline automatically').props.accessibilityState.checked).toBe(true);
  });
});

describe('Music folders', () => {
  it('MOB-FOLD-001 a phone with no scanned folders shows no made-up folders', () => {
    const { queryByText } = render(<FoldersScreen />);
    expect(queryByText('WhatsApp Audio')).toBeNull();
    expect(queryByText('Last scan 12 min ago')).toBeNull();
  });
});
