import type { Mode, PlayingFrom, Track } from '../types';
import { api } from '../api/api';
import { fetchAllPages } from '../../../shared/api/pages';
import { getLocalSnapshot, resolveLocalRefs } from '../storage/local';
import { getOfflinePlaylists } from '../storage/offlinePlaylists';
import { downloads, getDownloadsSnapshot } from '../storage/downloads';
import { mergeSongs } from '../screens/library/helpers';

const libraryPages = (filter: 'all' | 'liked') =>
  fetchAllPages((cursor) => api.getLibraryTracks({ filter, sort: 'addedAt', order: 'desc', limit: 100, cursor }));

/** The device's own albums and artists (Library, in Offline Mode) by the id their queue carries. */
export const localGroupId = (kind: 'album' | 'artist', name: string): string => `${kind}:${name}`;

const libraryList = async (from: PlayingFrom, mode: Mode): Promise<Track[]> => {
  const local = getLocalSnapshot();
  const id = from.id ?? '';
  if (id.startsWith('album:')) return local.tracks.filter((t) => id === localGroupId('album', t.album ?? ''));
  if (id.startsWith('artist:')) return local.tracks.filter((t) => id === localGroupId('artist', t.artist));
  switch (from.nameKey) {
    case 'library:tab.downloads':
      return getDownloadsSnapshot()
        .items.filter((d) => d.status === 'done')
        .map(downloads.toTrack);
    case 'library:tab.songs':
      if (mode === 'offline') return local.tracks;
      return mergeSongs(resolveLocalRefs(await libraryPages('all'), local), local.tracks, 'addedAt', true, false);
    case 'library:library.liked':
      return mode === 'offline' ? [] : resolveLocalRefs(await libraryPages('liked'), local);
    case 'library:library.mostPlayed':
      return mode === 'offline' ? [] : resolveLocalRefs((await api.getMostPlayed()).items, local);
    default:
      return [];
  }
};

/** Whether a reopened queue has a list to load the rest of its songs from (a search has none). */
export const hasList = (from: PlayingFrom | null): from is PlayingFrom =>
  !!from && ['playlist', 'album', 'artist', 'library'].includes(from.kind.toLowerCase()) && !!(from.id || from.nameKey);

/** All songs of the list a queue came from; empty when it can't be read here, e.g. offline. */
export const loadList = async (from: PlayingFrom, mode: Mode): Promise<Track[]> => {
  const kind = from.kind.toLowerCase();
  if (kind === 'library') return libraryList(from, mode);
  const { id } = from;
  if (!id) return [];
  if (mode === 'offline') return kind === 'playlist' ? (getOfflinePlaylists().songs.get(id) ?? []) : [];
  if (kind === 'album') return fetchAllPages((cursor) => api.getAlbumTracks(id, cursor));
  if (kind === 'artist') return (await api.getArtistTopTracks(id)).items;
  if (id.startsWith('sonare:')) return (await api.getMyPlaylistTracks(id)).items;
  return fetchAllPages((cursor) => api.getPlaylistTracks(id, cursor));
};
