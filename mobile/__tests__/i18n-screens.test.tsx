import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import * as NetInfo from '@react-native-community/netinfo';
import { HomeScreen } from '../src/screens/Home';
import { SearchScreen } from '../src/screens/Search';
import { SettingsScreen } from '../src/screens/Settings';
import { SignInScreen } from '../src/screens/SignIn';
import { DownloadsScreen } from '../src/screens/Downloads';
import { SongRow } from '../src/components/music/SongRow';
import { Waveform } from '../src/components/music/Waveform';
import { SourceGlyph } from '../src/components/music/SourceGlyph';
import { TrackDownloadButton } from '../src/components/music/TrackDownloadButton';
import { DownloadAllButton } from '../src/components/music/DownloadAllButton';
import { api } from '../src/data/api';
import { useAuthStore } from '../src/data/auth';
import { useModeStore } from '../src/store/mode';
import { usePlayerStore } from '../src/store/player';
import { useDownloadsStore } from '../src/store/downloads';
import { useLibraryStore } from '../src/store/library';
import { useSnackbarStore } from '../src/store/snackbar';
import { useRecentSearchesStore } from '../src/store/recentSearches';
import { makeDownload, makeTrack, page } from '../test-utils';
import { useFakeHindi } from '../test-utils/fakeHindi';

jest.mock('@react-navigation/native', () => require('../test-utils').navigationMock());

const stub = <K extends keyof typeof api>(name: K, impl: (...args: any[]) => any) =>
  jest.spyOn(api, name).mockImplementation(impl as never);

const downloadsWith = (items: Record<string, ReturnType<typeof makeDownload>>) => {
  const actions = { enqueue: jest.fn(() => 1), pause: jest.fn(async () => {}), resume: jest.fn() };
  useDownloadsStore.setState({ items, location: { label: 'Music/Sonare' } as never, ...actions } as never);
  return actions;
};

beforeEach(() => {
  jest.restoreAllMocks();
  useModeStore.setState({ mode: 'online' });
  useAuthStore.setState({ status: 'guest', user: null } as never);
  usePlayerStore.setState({ currentTrack: null, queue: [], index: 0, isPlaying: false });
  useLibraryStore.setState({ favouriteIds: {}, playlists: [] });
  useRecentSearchesStore.setState({ searches: [] });
  downloadsWith({});
  (NetInfo.useNetInfo as jest.Mock).mockReturnValue({ isConnected: true, isInternetReachable: true });
  stub('trending', async () => page([]));
  stub('suggestions', async () => []);
});

describe('Screens in a stand-in Hindi', () => {
  useFakeHindi(['common', 'home', 'search', 'library', 'player', 'settings', 'auth']);

  it('MOB-I18N-SHELL-001 the Downloads screen header reads in the app language', () => {
    const { getByText, getByLabelText } = render(<DownloadsScreen />);
    expect(getByText('«Downloads»')).toBeTruthy();
    expect(getByLabelText('«Go back»')).toBeTruthy();
    expect(getByLabelText('«Download settings»')).toBeTruthy();
  });

  it('MOB-I18N-HOME-001 a guest Home greets and explains guest mode in the app language', () => {
    const { getByText } = render(<HomeScreen />);
    expect(getByText('«Welcome to Sonare»')).toBeTruthy();
    expect(getByText("«You're listening as a guest»")).toBeTruthy();
  });

  it('MOB-I18N-SEARCH-001 our genres read in the app language; a genre only the server knows keeps its name', async () => {
    const search = stub('search', async () => page([]));
    stub('genres', async () => [
      { id: 'lofi', name: 'Lo-fi' },
      { id: 'sufi', name: 'Sufi', query: 'sufi songs' },
    ]);
    const { getByLabelText, getByText, findByLabelText } = render(<SearchScreen />);
    fireEvent.changeText(getByLabelText('«Search all music»'), 'lofi');
    await waitFor(() => expect(search).toHaveBeenCalled());
    fireEvent.press(getByText('«Genres»'));
    expect(getByText('«Browse categories»')).toBeTruthy();
    expect(await findByLabelText('«Browse «Lo-fi»»')).toBeTruthy();
    expect(getByLabelText('«Browse Sufi»')).toBeTruthy();
  });

  it("MOB-I18N-LIBRARY-001 one song's download control is labelled in the app language", () => {
    const song = makeTrack();
    let dl = downloadsWith({});
    const { getByLabelText, rerender } = render(<TrackDownloadButton track={song} />);
    fireEvent.press(getByLabelText('«Download»'));
    expect(dl.enqueue).toHaveBeenCalledWith([song]);

    dl = downloadsWith({ [song.id]: makeDownload(song, { status: 'downloading', receivedBytes: 1, totalBytes: 4 }) });
    rerender(<TrackDownloadButton track={song} />);
    expect(getByLabelText('«Downloading 25% - pause»')).toBeTruthy();
  });

  it('MOB-I18N-LIBRARY-002 downloading an album: the button and its snackbar read in the app language', () => {
    const tracks = [makeTrack(), makeTrack()];
    const alert = jest.spyOn(Alert, 'alert');
    const { getByLabelText } = render(<DownloadAllButton tracks={tracks} />);
    fireEvent.press(getByLabelText('«Download all»'));
    expect(useSnackbarStore.getState().current).toMatchObject({
      title: '«Added to downloads»',
      subtitle: '«2 songs will be saved to Music/Sonare.»',
    });
    expect(alert).not.toHaveBeenCalled();
  });

  it('MOB-I18N-PLAYER-001 the waveform and the on-this-phone mark are labelled in the app language', () => {
    expect(render(<Waveform trackId="t" progress={0} mode="online" />).getByLabelText('«Seek»')).toBeTruthy();
    expect(render(<SourceGlyph source="local" />).getByLabelText('«On this device»')).toBeTruthy();
  });

  it('MOB-I18N-SETTINGS-001 Settings reads in the app language', () => {
    const { getAllByText, getByLabelText } = render(<SettingsScreen />);
    expect(getAllByText('«Settings»').length).toBeGreaterThan(0);
    expect(getByLabelText('«App language»')).toBeTruthy();
  });

  it('MOB-I18N-SETTINGS-002 Sign in reads and checks the form in the app language', () => {
    const { getByLabelText, getByText } = render(<SignInScreen />);
    fireEvent.changeText(getByLabelText('«Email»'), 'not-an-email');
    fireEvent.press(getByLabelText('«Sign in»'));
    expect(getByText('«Enter a valid email address»')).toBeTruthy();
  });
});

describe('English counts', () => {
  it('MOB-I18N-LIBRARY-003 English counts pick one or other from the base key', () => {
    const one = render(
      <SongRow track={makeTrack({ artist: 'A', album: null, playCount: 1 })} showPlayCount onPress={() => {}} />,
    );
    expect(one.getByText('A · 1 play')).toBeTruthy();
    const many = render(
      <SongRow track={makeTrack({ artist: 'B', album: null, playCount: 1200 })} showPlayCount onPress={() => {}} />,
    );
    expect(many.getByText('B · 1200 plays')).toBeTruthy();

    downloadsWith({});
    const alert = jest.spyOn(Alert, 'alert');
    fireEvent.press(render(<DownloadAllButton tracks={[makeTrack()]} />).getByLabelText('Download all'));
    expect(useSnackbarStore.getState().current).toMatchObject({
      title: 'Added to downloads',
      subtitle: '1 song will be saved to Music/Sonare.',
    });
    expect(alert).not.toHaveBeenCalled();
  });
});
