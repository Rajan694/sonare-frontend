import { fetchAllPages } from '../../../shared/api/pages';
import type { PlayingFrom } from '../../../shared/player/queue';
import { downloadedTracks, useDownloadsStore } from '../store/downloads';
import { deviceTracks, tracksInFolder, useLocalMusicStore } from '../store/localMusic';
import { useModeStore } from '../store/mode';
import { useNetworkStore } from '../store/network';
import { useOfflinePlaylistsStore } from '../store/offlinePlaylists';
import { api, isOwnPlaylist } from './api';
import type { Track } from './types';

/** The phone's own albums, artists and folders by the id their queue carries (as on desktop). */
export const localGroupId = (kind: 'album' | 'artist' | 'folder', name: string): string => `${kind}:${name}`;

const isOnline = () => useModeStore.getState().mode === 'online' && useNetworkStore.getState().connected;

const phoneTracks = (): Track[] => [
  ...downloadedTracks(useDownloadsStore.getState().items),
  ...deviceTracks(useLocalMusicStore.getState()),
];

/** The library's songs that stream; files on another device can't play here. */
const libraryPages = async (filter: 'all' | 'liked'): Promise<Track[]> =>
  (await fetchAllPages((cursor) => api.libraryTracks({ filter, sort: 'addedAt', limit: 100, cursor }))).filter(
    (track) => track.source === 'server',
  );

const libraryList = async (from: PlayingFrom): Promise<Track[]> => {
  const id = from.id ?? '';
  if (id.startsWith('album:')) return phoneTracks().filter((t) => id === localGroupId('album', t.album ?? ''));
  if (id.startsWith('artist:')) return phoneTracks().filter((t) => id === localGroupId('artist', t.artist));
  switch (from.nameKey) {
    case 'library:tab.downloads':
      return downloadedTracks(useDownloadsStore.getState().items);
    case 'library:tab.songs':
      return isOnline() ? libraryPages('all') : phoneTracks();
    case 'library:library.liked':
      return isOnline() ? libraryPages('liked') : [];
    case 'library:library.mostPlayed':
      return isOnline() ? (await api.mostPlayed(50)).items.filter((track) => track.source === 'server') : [];
    default:
      return [];
  }
};

/** Whether a reopened queue has a list to load the rest of its songs from (a search has none). */
export const hasList = (from: PlayingFrom | null): from is PlayingFrom =>
  !!from &&
  ['playlist', 'album', 'artist', 'library', 'folder'].includes(from.kind.toLowerCase()) &&
  !!(from.id || from.nameKey);

/** All songs of the list a queue came from; empty when it can't be read here, e.g. offline. */
export const loadList = async (from: PlayingFrom): Promise<Track[]> => {
  const kind = from.kind.toLowerCase();
  if (kind === 'library') return libraryList(from);
  const { id } = from;
  if (!id) return [];
  if (kind === 'folder') {
    return tracksInFolder(
      id.slice('folder:'.length),
      useLocalMusicStore.getState().songs,
      useDownloadsStore.getState().items,
    );
  }
  if (!isOnline()) return kind === 'playlist' ? (useOfflinePlaylistsStore.getState().tracks[id] ?? []) : [];
  if (kind === 'album') return fetchAllPages((cursor) => api.albumTracks(id, cursor));
  if (kind === 'artist') return (await api.artistTopTracks(id)).items;
  if (isOwnPlaylist(id)) return (await api.myPlaylistTracks(id)).items;
  return fetchAllPages((cursor) => api.playlistTracks(id, cursor));
};
