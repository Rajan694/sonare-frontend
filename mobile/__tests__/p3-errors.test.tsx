import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import * as NetInfo from '@react-native-community/netinfo';
import { MiniPlayer } from '../src/components/music/MiniPlayer';
import { ArtistScreen } from '../src/screens/Artist';
import { PlaylistsScreen } from '../src/screens/Playlists';
import { PlaylistDetailScreen } from '../src/screens/PlaylistDetail';
import { api } from '../src/data/api';
import { useAuthStore } from '../src/data/auth';
import { useModeStore } from '../src/store/mode';
import { usePlayerStore } from '../src/store/player';
import { useLibraryStore } from '../src/store/library';
import { useSnackbarStore, showErrorSnackbar } from '../src/store/snackbar';
import * as errorReporting from '../src/lib/errorReporting';
import { NetworkError } from '../src/data/http';
import { alice, makeArtist, makeTrack, page, route } from '../test-utils';

jest.mock('@react-navigation/native', () => require('../test-utils').navigationMock());

const song = makeTrack({ title: 'Reckoner', artist: 'Radiohead' });

const stub = <K extends keyof typeof api>(name: K, impl: (...args: any[]) => any) =>
  jest.spyOn(api, name).mockImplementation(impl as never);

beforeEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
  useSnackbarStore.setState({ current: null, visible: false });
  useAuthStore.setState({ status: 'signedIn', user: alice } as never);
  useModeStore.setState({ mode: 'online' });
  usePlayerStore.setState({
    currentTrack: song,
    queue: [song],
    index: 0,
    isPlaying: false,
    shuffle: false,
    positionMs: 0,
    durationMs: 0,
  });
  useLibraryStore.setState({ favouriteIds: {}, playlists: [], playlistsLoaded: true, followingArtistIds: {} });
  (NetInfo.useNetInfo as jest.Mock).mockReturnValue({ isConnected: true, isInternetReachable: true });
});

describe('Step 3c — swallowed errors surface with Retry', () => {
  it('MOB-P3-013 showErrorSnackbar reports the error, shows Retry, and Retry runs the action again', async () => {
    const report = jest.spyOn(errorReporting, 'reportError').mockImplementation(() => {});
    const retry = jest.fn();
    act(() => showErrorSnackbar(new Error('boom'), retry));
    expect(report).toHaveBeenCalledWith(expect.any(Error));
    const shown = useSnackbarStore.getState().current!;
    expect(shown).toMatchObject({ title: 'Something went wrong', icon: 'info' });
    expect(shown.action?.label).toBe('Retry');
    act(() => shown.action!.onPress());
    expect(retry).toHaveBeenCalledTimes(1);

    // A caller title wins over the generic one.
    act(() => showErrorSnackbar(new Error('boom'), retry, 'Could not load your playlists'));
    expect(useSnackbarStore.getState().current?.title).toBe('Could not load your playlists');

    // Offline noise is reported (reportError drops it itself) but still offers Retry.
    act(() => showErrorSnackbar(new NetworkError(), retry));
    expect(report).toHaveBeenCalledWith(expect.any(NetworkError));
    expect(useSnackbarStore.getState().current?.action?.label).toBe('Retry');
  });

  it('MOB-P3-014 MiniPlayer like failure rolls the heart back and Retry likes the song', async () => {
    const save = stub('setFavourite', async () => undefined);
    save.mockRejectedValueOnce(new Error('boom'));
    const { getByLabelText } = render(<MiniPlayer />);
    await act(async () => fireEvent.press(getByLabelText('Add to favourites')));
    await waitFor(() => expect(useSnackbarStore.getState().visible).toBe(true));
    const shown = useSnackbarStore.getState().current!;
    expect(shown.title).toBe('Could not save to library');
    expect(shown.action?.label).toBe('Retry');
    expect(useLibraryStore.getState().isFavourite(song.id)).toBe(false);
    await act(async () => shown.action!.onPress());
    expect(save).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenLastCalledWith(song.id, true, song);
    expect(useLibraryStore.getState().isFavourite(song.id)).toBe(true);
  });

  it('MOB-P3-015 Artist follow failure turns Follow back and Retry follows', async () => {
    route.params = { id: 'yt:rh' };
    stub('artist', async () => makeArtist({ id: 'yt:rh', name: 'Portishead', following: false }));
    stub('artistTopTracks', async () => page([]));
    stub('artistAlbums', async () => page([]));
    const follow = stub('setFollowing', async () => ({ ok: true }));
    follow.mockRejectedValueOnce(new Error('boom'));
    const { findByText, getByLabelText } = render(<ArtistScreen />);
    await findByText('Portishead');
    await act(async () => fireEvent.press(getByLabelText('Follow')));
    await waitFor(() => expect(useSnackbarStore.getState().visible).toBe(true));
    // Rolled back: still Follow, not Unfollow.
    expect(getByLabelText('Follow')).toBeTruthy();
    const shown = useSnackbarStore.getState().current!;
    expect(shown.title).toBe('Could not follow artist');
    expect(shown.action?.label).toBe('Retry');
    await act(async () => shown.action!.onPress());
    await waitFor(() => expect(getByLabelText('Unfollow')).toBeTruthy());
    expect(follow).toHaveBeenCalledTimes(2);
  });

  it('MOB-P3-016 Playlists saved-list failure shows the error with Retry, which reloads it', async () => {
    const saved = stub('savedPlaylists', async () => page([]));
    saved.mockRejectedValueOnce(new Error('boom'));
    jest.spyOn(useLibraryStore.getState(), 'reloadPlaylists').mockResolvedValue();
    render(<PlaylistsScreen />);
    await waitFor(() => expect(useSnackbarStore.getState().visible).toBe(true));
    const shown = useSnackbarStore.getState().current!;
    expect(shown.title).toBe("Couldn't load your saved playlists");
    expect(shown.action?.label).toBe('Retry');
    await act(async () => shown.action!.onPress());
    expect(saved.mock.calls.length).toBeGreaterThan(1);
  });

  it('MOB-P3-017 library load failure on one part still applies the rest and Retry reloads all', async () => {
    const favs = stub('favouriteIds', async () => ({ ids: [song.id] }));
    favs.mockRejectedValueOnce(new Error('boom'));
    stub('myPlaylists', async () => page([]));
    stub('libraryArtists', async () => page([]));
    await act(async () => {
      await useLibraryStore.getState().load();
    });
    expect(useLibraryStore.getState().playlistsLoaded).toBe(true);
    const shown = useSnackbarStore.getState().current!;
    expect(shown.title).toBe("Couldn't load your library");
    expect(shown.action?.label).toBe('Retry');
    await act(async () => shown.action!.onPress());
    expect(favs.mock.calls.length).toBeGreaterThan(1);
    expect(useLibraryStore.getState().isFavourite(song.id)).toBe(true);
  });

  it('MOB-P3-019 a signed-in launch with no connection loads the library quietly', async () => {
    const report = jest.spyOn(errorReporting, 'reportError');
    stub('favouriteIds', async () => Promise.reject(new NetworkError()));
    stub('myPlaylists', async () => Promise.reject(new NetworkError()));
    stub('libraryArtists', async () => Promise.reject(new NetworkError()));
    await act(async () => {
      await useLibraryStore.getState().load();
    });
    expect(useLibraryStore.getState().playlistsLoaded).toBe(true);
    expect(useSnackbarStore.getState().visible).toBe(false);
    expect(report).not.toHaveBeenCalled();
  });

  it('MOB-P3-018 PlaylistDetail rename: a failed list refresh after saving shows Retry', async () => {
    route.params = { id: 'sonare:pl1' };
    stub('myPlaylist', async () => ({ id: 'sonare:pl1', name: 'Old name', description: '' }) as never);
    stub('myPlaylistTracks', async () => page([]));
    stub('updatePlaylist', async () => ({}) as never);
    const reloadLists = jest
      .spyOn(useLibraryStore.getState(), 'reloadPlaylists')
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(undefined);
    const { findByLabelText, findByText, getByText } = render(<PlaylistDetailScreen />);
    await findByText('Old name');
    // Open rename via the menu button, type a new name, save.
    fireEvent.press(await findByLabelText('Playlist options'));
    fireEvent.press(await findByText('Rename'));
    fireEvent.changeText(await findByLabelText('Playlist name'), 'New name');
    fireEvent.press(getByText('Save'));
    await waitFor(() => expect(useSnackbarStore.getState().visible).toBe(true));
    const shown = useSnackbarStore.getState().current!;
    expect(shown.title).toBe("Couldn't load your playlists");
    expect(shown.action?.label).toBe('Retry');
    await act(async () => shown.action!.onPress());
    expect(reloadLists).toHaveBeenCalledTimes(2);
  });
});
