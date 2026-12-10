import React from 'react';
import { act, render } from '@testing-library/react-native';
import { NowPlayingScreen } from '../src/screens/NowPlaying';
import { api } from '../src/data/api';
import { useAuthStore } from '../src/data/auth';
import i18n, { playingFromName } from '../src/i18n';
import { useModeStore } from '../src/store/mode';
import { usePlayerStore, type PlayingFrom } from '../src/store/player';
import { useSnackbarStore } from '../src/store/snackbar';
import { makeTrack } from '../test-utils';

jest.mock('@react-navigation/native', () => require('../test-utils').navigationMock());

/**
 * "Playing from …" names the app wrote ("Liked Songs", "AI picks") carry their catalog key, so
 * Now Playing shows them in today's language rather than the one the queue was started in.
 */

const song = makeTrack({ title: 'Nude', artist: 'Radiohead', album: 'In Rainbows' });
const liked: PlayingFrom = { kind: 'Library', name: 'पसंद किए गाने', nameKey: 'library:library.liked' };

beforeEach(() => {
  jest.restoreAllMocks();
  useAuthStore.setState({ status: 'guest', user: null } as never);
  useModeStore.setState({ mode: 'online' });
  usePlayerStore.setState({
    currentTrack: song,
    queue: [song],
    index: 0,
    isPlaying: true,
    positionMs: 0,
    durationMs: 240_000,
    error: null,
    playingFrom: liked,
    shuffle: false,
    repeat: 'off',
  });
  jest.spyOn(api, 'peaks').mockResolvedValue({ peaks: [1, 2, 3] } as never);
});

afterEach(async () => {
  await act(() => i18n.changeLanguage('en'));
});

describe('Playing from in the app language', () => {
  it('MOB-PLAYFROM-001 Now Playing shows a name started in Hindi in English, and follows a switch back', async () => {
    const view = render(<NowPlayingScreen />);
    expect(view.getByText('Playing from Library')).toBeTruthy();
    expect(view.getByText('Liked Songs')).toBeTruthy();
    await act(() => i18n.changeLanguage('hi'));
    expect(view.getByText('पसंद किए गाने')).toBeTruthy();
    expect(view.getByText('लाइब्रेरी से चल रहा है')).toBeTruthy();
    await act(() => i18n.changeLanguage('en'));
    expect(view.getByText('Liked Songs')).toBeTruthy();
  });

  it('MOB-PLAYFROM-002 user names show as saved; a key fills its placeholders; an unknown key falls back to the name', () => {
    expect(playingFromName({ kind: 'Playlist', name: 'Gym' })).toBe('Gym');
    expect(playingFromName({ kind: 'Search', name: 'AI के सुझाव', nameKey: 'search:aiPicks.title' })).toBe('AI picks');
    expect(
      playingFromName({ kind: 'Search', name: 'x', nameKey: 'search:queueName', nameArgs: { query: 'lofi' } }),
    ).toBe('“lofi”');
    expect(playingFromName({ kind: 'Library', name: 'Old name', nameKey: 'library:gone.fromCatalog' })).toBe(
      'Old name',
    );
  });

  it('MOB-PLAYFROM-003 playing from Liked again after a language switch keeps the lined-up songs; another list offers Undo', () => {
    const [a, b, c] = [makeTrack({ title: 'A' }), makeTrack({ title: 'B' }), makeTrack({ title: 'C' })];
    useSnackbarStore.setState({ current: null } as never);
    act(() => usePlayerStore.getState().playTrack(a, [a, b, c], liked));
    // C was unliked meanwhile, so the new Liked list no longer has it: still the same list.
    act(() => usePlayerStore.getState().playTrack(b, [a, b], { ...liked, name: 'Liked Songs' }));
    expect(useSnackbarStore.getState().current).toBeNull();
    act(() => usePlayerStore.getState().playTrack(a, [a, b, c], liked));
    act(() =>
      usePlayerStore
        .getState()
        .playTrack(b, [a, b], { kind: 'Library', name: 'Most played', nameKey: 'library:library.mostPlayed' }),
    );
    expect(useSnackbarStore.getState().current?.subtitle).toBe('Your queue was replaced');
  });
});
