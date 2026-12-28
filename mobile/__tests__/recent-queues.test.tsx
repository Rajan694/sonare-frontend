import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert, NativeModules } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AudioEngine } from '../src/components/music/AudioEngine';
import { LibraryScreen } from '../src/screens/Library';
import { QueueScreen } from '../src/screens/Queue';
import { RecentQueuesScreen } from '../src/screens/RecentQueues';
import { api } from '../src/data/api';
import { useAuthStore } from '../src/data/auth';
import { hasList, loadList, localGroupId } from '../src/data/queueList';
import { playRecentQueue } from '../src/lib/playRecentQueue';
import { useDownloadsStore } from '../src/store/downloads';
import { useLibraryStore } from '../src/store/library';
import { useModeStore } from '../src/store/mode';
import { useOfflinePlaylistsStore } from '../src/store/offlinePlaylists';
import { canPlay, usePlayerStore, type PlayingFrom } from '../src/store/player';
import { forgetQueue, loadRecentQueues, saveRecentQueues, useRecentQueuesStore } from '../src/store/recentQueues';
import { useSnackbarStore } from '../src/store/snackbar';
import { ApiError } from '../../shared/api/client';
import { newRecentId, noRecentQueues, type DeviceQueue } from '../../shared/player/recentQueues';
import { alice, makeDownload, makePlaylist, makeTrack, nav, page } from '../test-utils';
import type { Track } from '../src/data/types';

jest.mock('@react-navigation/native', () => require('../test-utils').navigationMock());

const { mockEventEmitter } = require('../jest.setup');
const native = NativeModules.SonarePlayer as Record<string, jest.Mock>;
/** The song has loaded: progress before that belongs to the one before. */
const loaded = (track: Track, more: object = {}) =>
  waitFor(() => expect(native.load).toHaveBeenLastCalledWith(expect.objectContaining({ id: track.id, ...more })));

const player = () => usePlayerStore.getState();
const recent = () => useRecentQueuesStore.getState().items;
const ids = (tracks: { id: string }[]) => tracks.map((track) => track.id);
const songs = (name: string, count: number): Track[] =>
  Array.from({ length: count }, (_, i) => makeTrack({ id: `yt:${name}${i}`, title: `${name} ${i}` }));

const play = (list: Track[], from?: PlayingFrom, at = 0) => act(() => player().playTrack(list[at], list, from));
/** One of the queue's songs counted as a play. */
const hear = (positionMs = 45_000) =>
  act(() => usePlayerStore.setState((s) => ({ recentId: s.recentId ?? newRecentId(), positionMs })));
const signIn = (user: unknown = alice) =>
  act(() => useAuthStore.setState({ status: user ? 'signedIn' : 'guest', user } as never));

const entry = (over: Partial<DeviceQueue> = {}): DeviceQueue => {
  const tracks = over.tracks ?? songs('saved', 3);
  return {
    id: newRecentId(),
    sourceKey: null,
    playingFrom: null,
    tracks,
    trackCount: tracks.length,
    position: 0,
    positionMs: 0,
    shuffle: false,
    repeat: 'off',
    name: 'Late night lofi',
    nameState: 'ready',
    lastPlayedAt: Date.now() - 3_600_000,
    ...over,
  } as DeviceQueue;
};

let list: jest.SpyInstance;
let save: jest.SpyInstance;
let remove: jest.SpyInstance;

beforeAll(() => {
  jest.spyOn(api, 'stream').mockImplementation(async (id: string) => ({ url: `/api/v1/stream/${id}` }) as never);
  render(<AudioEngine />);
});

beforeEach(async () => {
  jest.useRealTimers();
  nav.navigate.mockClear();
  nav.goBack.mockClear();
  (Alert.alert as jest.Mock).mockClear();
  list = jest.spyOn(api, 'recentQueues').mockResolvedValue({ items: [] });
  save = jest.spyOn(api, 'saveRecentQueue').mockImplementation(async (id, body) => ({ ...body, id }) as never);
  remove = jest.spyOn(api, 'deleteRecentQueue').mockResolvedValue(undefined);
  useModeStore.setState({ mode: 'online' } as never);
  await loadRecentQueues();
  signIn();
  act(() => {
    saveRecentQueues(noRecentQueues);
    useDownloadsStore.setState({ items: {} });
    useSnackbarStore.setState({ current: null, visible: false });
    usePlayerStore.setState({
      currentTrack: null,
      queue: [],
      index: 0,
      isPlaying: false,
      repeat: 'off',
      shuffle: false,
      positionMs: 0,
      playingFrom: null,
      recentId: null,
      loadingList: null,
      endedPlayId: null,
    });
  });
});

afterEach(() => jest.useRealTimers());

describe('keeping queues', () => {
  it('MOB-RQ-001 a queue that was heard is kept when another list starts, on the phone and in the account', async () => {
    const first = songs('a', 14);
    play(first, { kind: 'Search', name: '“a”' }, 2);
    hear(61_000);
    const { recentId } = player();
    play(songs('b', 3));
    expect(recent()).toHaveLength(1);
    expect(recent()[0]).toMatchObject({ id: recentId, position: 0, positionMs: 61_000, sourceKey: null });
    expect(ids(recent()[0].tracks)).toEqual(ids(first.slice(2, 12)));
    expect(player().recentId).toBeNull();
    await waitFor(() => expect(save).toHaveBeenCalledWith(recentId, expect.objectContaining({ positionMs: 61_000 })));
    await waitFor(async () => expect(await AsyncStorage.getItem('sonare.recentQueues')).toContain(recentId!));
  });

  it('MOB-RQ-002 a queue nobody listened to, and a guest’s, are not kept', () => {
    play(songs('a', 3));
    play(songs('b', 3));
    expect(recent()).toEqual([]);
    signIn(null);
    hear();
    play(songs('c', 3));
    expect(recent()).toEqual([]);
  });

  it('MOB-RQ-003 a song played for 30 seconds makes its queue one to keep', async () => {
    const [track] = songs('a', 1);
    play([{ ...track, durationMs: 200_000 }]);
    await loaded(track);
    await act(async () => {});
    const progress = (positionMs: number) =>
      act(() => mockEventEmitter.emit('SonarePlayer.progress', { positionMs, durationMs: 200_000, bufferedMs: 0 }));
    progress(29_000);
    expect(player().recentId).toBeNull();
    progress(30_500);
    const { recentId } = player();
    expect(recentId).toEqual(expect.any(String));
    progress(31_000);
    expect(player().recentId).toBe(recentId);
  });

  it('MOB-RQ-004 a queue played to its end is kept from its first song', () => {
    const first = songs('a', 3);
    play(first, undefined, 2);
    hear();
    act(() => player().onTrackEnded());
    play(songs('b', 3));
    expect(recent()[0]).toMatchObject({ position: 0, positionMs: 0 });
    expect(recent()[0].tracks[0].id).toBe(first[0].id);
  });

  it('MOB-RQ-005 another song of the same list keeps one queue; Undo brings the old queue back once', () => {
    const gym = songs('p', 5);
    const from = { kind: 'Playlist', name: 'Gym', id: 'sonare:gym' };
    play(gym, from);
    hear();
    const { recentId } = player();
    play(gym, from, 3);
    expect(recent()).toEqual([]);
    expect(player().recentId).toBe(recentId);
    play(songs('b', 3));
    act(() => useSnackbarStore.getState().current!.action!.onPress());
    expect(player().recentId).toBe(recentId);
    expect(ids(recent())).toEqual([recentId]);
  });

  it('MOB-RQ-006 a removed queue is gone from the phone and the account', async () => {
    play(songs('a', 3));
    hear();
    play(songs('b', 3));
    const { id } = recent()[0];
    act(() => forgetQueue(id));
    expect(recent()).toEqual([]);
    await waitFor(() => expect(remove).toHaveBeenCalledWith(id));
  });

  it('MOB-RQ-007 signing out deletes the phone’s copy', async () => {
    play(songs('a', 3));
    hear();
    play(songs('b', 3));
    await waitFor(async () => expect(await AsyncStorage.getItem('sonare.recentQueues')).not.toBeNull());
    signIn(null);
    expect(recent()).toEqual([]);
    await waitFor(async () => expect(await AsyncStorage.getItem('sonare.recentQueues')).toBeNull());
    signIn();
    expect(recent()).toEqual([]);
  });
});

describe('playing a recent queue', () => {
  it('MOB-RQ-008 it plays from its song and second, and the replaced queue takes its place', async () => {
    const other = songs('b', 3);
    play(other);
    hear();
    const saved = entry({ position: 1, positionMs: 72_000, repeat: 'all' });
    await act(() => playRecentQueue(saved));
    expect(player()).toMatchObject({ index: 1, positionMs: 72_000, repeat: 'all', isPlaying: true });
    await loaded(saved.tracks[1], { startMs: 72_000 });
    expect(player().recentId).toBe(saved.id);
    expect(ids(recent()[0].tracks)).toEqual(ids(other));
    // Undo gives back the queue and its own repeat.
    act(() => useSnackbarStore.getState().current!.action!.onPress());
    expect(player().repeat).toBe('off');
    expect(ids(player().queue)).toEqual(ids(other));
  });

  it('MOB-RQ-009 a playlist starts with its 10 songs and gets the others when they load', async () => {
    const all = songs('p', 25);
    let arrive: (value: unknown) => void = () => {};
    jest.spyOn(api, 'myPlaylistTracks').mockReturnValue(new Promise((resolve) => (arrive = resolve)) as never);
    const from = { kind: 'Playlist', name: 'Gym', id: 'sonare:gym' };
    const saved = entry({ playingFrom: from, sourceKey: 'playlist:sonare:gym', tracks: all.slice(5, 15), position: 0 });
    let done: Promise<void>;
    act(() => {
      done = playRecentQueue(saved);
    });
    expect(player().queue).toHaveLength(10);
    expect(player().loadingList).toBe(saved.id);
    await act(async () => {
      arrive({ items: all });
      await done;
    });
    expect(ids(player().queue)).toEqual(ids(all));
    expect(player()).toMatchObject({ index: 5, loadingList: null });
    expect(player().currentTrack!.id).toBe(all[5].id);
  });

  it('MOB-RQ-010 a deleted playlist still plays its 10; a list that loads too late is left out', async () => {
    const from = { kind: 'Playlist', name: 'Gym', id: 'sonare:gym' };
    const load = jest.spyOn(api, 'myPlaylistTracks').mockRejectedValue(new ApiError('gone', 404, 'NOT_FOUND'));
    const tracks = songs('p', 10);
    await act(() => playRecentQueue(entry({ playingFrom: from, tracks })));
    expect(ids(player().queue)).toEqual(ids(tracks));
    expect(player().loadingList).toBeNull();

    let arrive: (value: unknown) => void = () => {};
    load.mockReturnValue(new Promise((resolve) => (arrive = resolve)) as never);
    let done: Promise<void>;
    act(() => {
      done = playRecentQueue(entry({ playingFrom: from, tracks }));
    });
    const next = songs('b', 2);
    play(next);
    await act(async () => {
      arrive({ items: songs('p', 20) });
      await done;
    });
    expect(ids(player().queue)).toEqual(ids(next));
  });

  it('MOB-RQ-011 offline it starts at the next song on the phone, or not at all', async () => {
    const tracks = songs('p', 3);
    act(() => {
      useModeStore.setState({ mode: 'offline' } as never);
      useDownloadsStore.setState({ items: { [tracks[2].id]: makeDownload(tracks[2]) } });
    });
    expect(tracks.map((track) => canPlay(track))).toEqual([false, false, true]);
    await act(() => playRecentQueue(entry({ tracks: songs('q', 3) })));
    expect(player().currentTrack).toBeNull();
    await act(() => playRecentQueue(entry({ tracks, positionMs: 9_000 })));
    expect(player()).toMatchObject({ index: 2, positionMs: 0 });
  });
});

describe('the list behind a queue', () => {
  it('MOB-RQ-012 each kind of list loads its songs; a search has none', async () => {
    const all = songs('p', 3);
    expect(hasList(null)).toBe(false);
    expect(hasList({ kind: 'Search', name: 'a' })).toBe(false);
    expect(hasList({ kind: 'Artist', name: 'a', id: 'yt:a' })).toBe(false);
    expect(hasList({ kind: 'Folder', name: 'Music', id: localGroupId('folder', 'Music') })).toBe(true);

    const albumPages = jest
      .spyOn(api, 'albumTracks')
      .mockResolvedValueOnce({ items: all.slice(0, 2), meta: { nextCursor: 'more' } } as never)
      .mockResolvedValueOnce(page(all.slice(2)) as never);
    expect(ids(await loadList({ kind: 'Album', name: 'A', id: 'yt:album' }))).toEqual(ids(all));
    expect(albumPages).toHaveBeenLastCalledWith('yt:album', 'more');

    const library = jest
      .spyOn(api, 'libraryTracks')
      .mockResolvedValue(page([...all, makeTrack({ id: 'local:x', source: 'local' })]) as never);
    const liked = { kind: 'Library', name: 'Liked', nameKey: 'library:library.liked' };
    expect(ids(await loadList(liked))).toEqual(ids(all));
    expect(library).toHaveBeenLastCalledWith(expect.objectContaining({ filter: 'liked' }));

    act(() => useDownloadsStore.setState({ items: { [all[0].id]: makeDownload({ ...all[0], album: 'Blue' }) } }));
    const downloads = { kind: 'Library', name: 'Downloads', nameKey: 'library:tab.downloads' };
    expect(ids(await loadList(downloads))).toEqual([all[0].id]);
    expect(ids(await loadList({ kind: 'Library', name: 'Blue', id: localGroupId('album', 'Blue') }))).toEqual([
      all[0].id,
    ]);
  });

  it('MOB-RQ-013 offline, a saved playlist comes from the phone and an album has nothing to load', async () => {
    const all = songs('p', 3);
    act(() => {
      useModeStore.setState({ mode: 'offline' } as never);
      useOfflinePlaylistsStore.setState({ tracks: { 'sonare:gym': all } } as never);
    });
    expect(ids(await loadList({ kind: 'Playlist', name: 'Gym', id: 'sonare:gym' }))).toEqual(ids(all));
    expect(await loadList({ kind: 'Album', name: 'A', id: 'yt:album' })).toEqual([]);
  });
});

describe('the Recent queues screen', () => {
  const show = (items: DeviceQueue[]) => {
    act(() => saveRecentQueues({ items, removed: [] }));
    list.mockImplementation(async () => ({ items }));
    return render(<RecentQueuesScreen />);
  };

  it('MOB-RQ-014 the clock button opens it, also with nothing playing; a guest is asked to sign in', () => {
    const view = render(<QueueScreen />);
    fireEvent.press(view.getByLabelText('Recent queues'));
    expect(nav.navigate).toHaveBeenCalledWith('RecentQueues');
    play(songs('a', 2));
    expect(view.getByLabelText('Recent queues')).toBeTruthy();
    nav.navigate.mockClear();
    signIn(null);
    fireEvent.press(view.getByLabelText('Recent queues'));
    expect(Alert.alert).toHaveBeenCalled();
    expect(nav.navigate).not.toHaveBeenCalled();
  });

  it('MOB-RQ-015 shows the queue playing now, then the earlier ones without it', () => {
    const now = entry({ name: 'Rainy evening' });
    act(() => usePlayerStore.setState({ queue: now.tracks, currentTrack: now.tracks[0], recentId: now.id }));
    const view = show([now, entry()]);
    expect(view.getAllByText('Rainy evening')).toHaveLength(1);
    expect(view.queryByLabelText('Play Rainy evening')).toBeNull();
    expect(view.getByLabelText('Play Late night lofi')).toBeTruthy();
    expect(view.getByText('3 songs · 1 hour ago')).toBeTruthy();
  });

  it('MOB-RQ-016 with none it says what will be here', () => {
    expect(show([]).getByText('No recent queues yet')).toBeTruthy();
  });

  it('MOB-RQ-017 a tap plays the queue and goes back', () => {
    const saved = entry();
    const view = show([saved]);
    fireEvent.press(view.getByLabelText('Play Late night lofi'));
    expect(player().recentId).toBe(saved.id);
    expect(nav.goBack).toHaveBeenCalled();
  });

  it('MOB-RQ-018 offline it says how many songs are on the phone; a queue with none can’t be played', () => {
    const some = entry({ name: 'Some' });
    act(() => {
      useModeStore.setState({ mode: 'offline' } as never);
      useDownloadsStore.setState({ items: { [some.tracks[0].id]: makeDownload(some.tracks[0]) } });
    });
    const view = show([some, entry({ name: 'None', tracks: songs('q', 2) })]);
    expect(view.getByText('1 of 3 on this device')).toBeTruthy();
    fireEvent.press(view.getByLabelText('Play None'));
    expect(player().currentTrack).toBeNull();
  });

  it('MOB-RQ-019 the menu removes a queue, and saves an online one as a playlist under its name', async () => {
    const online = entry();
    const linked = entry({
      name: 'Gym',
      sourceKey: 'playlist:x',
      playingFrom: { kind: 'Playlist', name: 'Gym', id: 'x' },
    });
    const create = jest.fn().mockResolvedValue(makePlaylist({ id: 'sonare:new' }));
    useLibraryStore.setState({ createPlaylist: create, reloadPlaylists: jest.fn() } as never);
    const add = jest.spyOn(api, 'addToPlaylist').mockResolvedValue({} as never);
    const view = show([online, linked]);
    fireEvent.press(view.getByLabelText('More options for Gym'));
    expect(view.queryByText('Save as playlist')).toBeNull();
    fireEvent.press(view.getByText('Remove'));
    expect(recent().map((q) => q.name)).toEqual(['Late night lofi']);

    fireEvent.press(view.getByLabelText('More options for Late night lofi'));
    await act(async () => fireEvent.press(view.getByText('Save as playlist')));
    expect(create).toHaveBeenCalledWith('Late night lofi');
    expect(add).toHaveBeenCalledWith('sonare:new', online.tracks);
    expect(useSnackbarStore.getState().current!.title).toContain('Late night lofi');
  });

  it('MOB-RQ-020 while a name is still coming, it asks once more after 15 seconds', async () => {
    jest.useFakeTimers();
    show([entry({ nameState: 'pending' })]);
    await act(async () => jest.advanceTimersByTime(5_000));
    const asked = list.mock.calls.length;
    await act(async () => jest.advanceTimersByTime(11_000));
    expect(list.mock.calls.length).toBe(asked + 1);
    await act(async () => jest.advanceTimersByTime(60_000));
    expect(list.mock.calls.length).toBe(asked + 1);
    screen.unmount();
  });
});

describe('Recent Queues in the Library', () => {
  const openTab = (items: DeviceQueue[]) => {
    act(() => saveRecentQueues({ items, removed: [] }));
    const view = render(<LibraryScreen />);
    fireEvent.press(view.getByText('Recent Queues'));
    return view;
  };

  it('MOB-RQ-021 the Library tab lists the queues, and playing one stays there', async () => {
    jest.spyOn(api, 'libraryTracks').mockResolvedValue(page([]) as never);
    const saved = entry();
    list.mockResolvedValue({ items: [saved] });
    const view = openTab([saved]);
    await act(async () => fireEvent.press(view.getByLabelText('Play Late night lofi')));
    expect(player().currentTrack!.id).toBe(saved.tracks[0].id);
    expect(nav.goBack).not.toHaveBeenCalled();
    expect(view.getByText('NOW PLAYING', { exact: false })).toBeTruthy();
  });

  it('MOB-RQ-022 an offline guest is asked to sign in', () => {
    signIn(null);
    useModeStore.setState({ mode: 'offline' } as never);
    const view = openTab([entry()]);
    expect(view.getByText('Create a free account to keep your recent queues.')).toBeTruthy();
    expect(view.queryByLabelText('Play Late night lofi')).toBeNull();
  });
});
