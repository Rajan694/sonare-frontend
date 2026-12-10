import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { PlaylistDetailScreen } from '../src/screens/PlaylistDetail';
import { DownloadAllButton } from '../src/components/music/DownloadAllButton';
import { Button } from '../src/components/ui/Button';
import { api } from '../src/data/api';
import { useAuthStore } from '../src/data/auth';
import { useModeStore } from '../src/store/mode';
import { usePlayerStore } from '../src/store/player';
import { useDownloadsStore } from '../src/store/downloads';
import { useLibraryStore } from '../src/store/library';
import { useSnackbarStore } from '../src/store/snackbar';
import { useTrackMenuStore } from '../src/store/trackMenu';
import type { Track } from '../src/data/types';
import * as NetInfo from '@react-native-community/netinfo';
import { alice, makePlaylist, makeTrack, page, route } from '../test-utils';

jest.mock('@react-navigation/native', () => require('../test-utils').navigationMock());

const stub = <K extends keyof typeof api>(name: K, impl: (...args: any[]) => any) =>
  jest.spyOn(api, name).mockImplementation(impl as never);

const own = [
  makeTrack({ title: 'Alpha', entryId: 'row-a' }),
  makeTrack({ title: 'Bravo', entryId: 'row-b' }),
  makeTrack({ title: 'Charlie', entryId: 'row-c' }),
];

const openOwn = (tracks: Track[] = own) => {
  route.params = { id: 'sonare:gym' };
  stub('myPlaylist', async () => makePlaylist({ id: 'sonare:gym', name: 'Gym', trackCount: tracks.length }));
  stub('myPlaylistTracks', async () => page(tracks));
  jest.spyOn(useLibraryStore.getState(), 'reloadPlaylists').mockResolvedValue();
};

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
  useSnackbarStore.setState({ current: null, visible: false });
  useTrackMenuStore.setState({ track: null, view: 'menu', extraAction: undefined });
  (NetInfo.useNetInfo as jest.Mock).mockReturnValue({ isConnected: true, isInternetReachable: true });
  stub('suggestions', async () => []);
  stub('genres', async () => []);
});

const reorderLabels = (getAllByLabelText: (r: RegExp) => any[]) =>
  getAllByLabelText(/^Reorder /).map((n) => n.props.accessibilityLabel);

describe('outcome snackbars, playlist Undo, tap targets (Phase 4g)', () => {
  it('MOB-P4-030 removing a song shows an Undo snackbar that re-adds it at its old index', async () => {
    openOwn();
    const remove = stub('removeFromPlaylist', async () => ({ ok: true }));
    let served = [...own];
    stub('myPlaylistTracks', async () => page(served));
    const add = stub('addToPlaylist', async () => ({ ok: true }));
    const reorder = stub('reorderPlaylist', async () => ({ ok: true }));
    const screen = render(<PlaylistDetailScreen />);

    await waitFor(() => expect(screen.getByLabelText('Reorder Bravo')).toBeTruthy());
    fireEvent(screen.getByLabelText(`Bravo by ${own[1].artist}`), 'longPress');
    await act(async () => useTrackMenuStore.getState().extraAction?.onPress());

    expect(remove).toHaveBeenCalledWith('sonare:gym', { entryId: 'row-b', index: 1 });
    expect(screen.queryByLabelText(`Bravo by ${own[1].artist}`)).toBeNull();
    const current = useSnackbarStore.getState().current;
    expect(current?.title).toBe('Removed from playlist');
    expect(current?.subtitle).toBe('Bravo');
    expect(current?.action?.label).toBe('Undo');

    // Server now serves the re-added row (fresh entryId) appended at the end.
    served = [own[0], own[2], { ...own[1], entryId: 'row-b2' }];
    await act(async () => current?.action?.onPress());

    expect(add).toHaveBeenCalledWith('sonare:gym', [expect.objectContaining({ id: own[1].id })]);
    expect(reorder).toHaveBeenCalledWith('sonare:gym', { entryId: 'row-b2', to: 1 });
    expect(screen.getByLabelText(`Bravo by ${own[1].artist}`)).toBeTruthy();
    expect(reorderLabels(screen.getAllByLabelText)).toEqual(
      expect.arrayContaining(['Reorder Alpha', 'Reorder Bravo', 'Reorder Charlie']),
    );
  });

  it('MOB-P4-031 Download all confirms with a snackbar, not an alert', () => {
    const tracks = [makeTrack({ title: 'One' }), makeTrack({ title: 'Two', source: 'server' })];
    const enqueue = jest.fn();
    useDownloadsStore.setState({
      items: {},
      location: { label: 'Music/Sonare' } as never,
      enqueue,
    } as never);
    const { getByLabelText } = render(<DownloadAllButton tracks={tracks} />);
    fireEvent.press(getByLabelText('Download all'));
    expect(enqueue).toHaveBeenCalledWith(tracks);
    expect(useSnackbarStore.getState().current).toMatchObject({
      title: 'Added to downloads',
      subtitle: '2 songs will be saved to Music/Sonare.',
      icon: 'download',
    });
  });

  it('MOB-P4-032 disabled Button reports accessibilityState.disabled; enabled omits it', () => {
    const enabled = render(
      <Button onPress={() => {}} accessibilityLabel="Go">
        Go
      </Button>,
    );
    const enabledNode = enabled.UNSAFE_getByType('Pressable' as never) as unknown as {
      props: Record<string, unknown>;
    };
    expect(enabledNode.props.accessibilityState).toBeUndefined();
    expect(enabledNode.props.accessibilityRole).toBe('button');

    const disabledView = render(
      <Button onPress={() => {}} disabled accessibilityLabel="Go">
        Go
      </Button>,
    );
    const disabledNode = disabledView.UNSAFE_getByType('Pressable' as never) as unknown as {
      props: Record<string, unknown>;
    };
    expect(disabledNode.props.accessibilityState).toEqual({ disabled: true });
    expect(disabledNode.props.disabled).toBe(true);
  });

  it('MOB-P4-033 small Button spreads hitSlop to a 48 dp target', () => {
    const view = render(
      <Button size="sm" onPress={() => {}}>
        Tiny
      </Button>,
    );
    const node = view.UNSAFE_getByType('Pressable' as never) as unknown as { props: Record<string, unknown> };
    expect(node.props.hitSlop).toEqual({ top: 8, bottom: 8, left: 8, right: 8 });
  });

  it('MOB-P4-034 a failed remove restores the row and shows an error snackbar with Retry', async () => {
    openOwn();
    stub('removeFromPlaylist', async () => {
      throw new Error('Server is busy');
    });
    const screen = render(<PlaylistDetailScreen />);
    await waitFor(() => expect(screen.getByLabelText('Reorder Alpha')).toBeTruthy());
    fireEvent(screen.getByLabelText(`Alpha by ${own[0].artist}`), 'longPress');
    await act(async () => useTrackMenuStore.getState().extraAction?.onPress());
    expect(screen.getByLabelText(`Alpha by ${own[0].artist}`)).toBeTruthy();
    const current = useSnackbarStore.getState().current;
    expect(current?.title).toBe("Couldn't remove the song");
    expect(current?.action?.label).toBe('Retry');
  });
});
