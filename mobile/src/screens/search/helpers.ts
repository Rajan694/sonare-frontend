import { useEffect, useState } from 'react';
import type { Album, Playlist, SearchItem } from '../../data/types';
import i18n from '../../i18n';

export const ONLINE_FILTERS = ['all', 'songs', 'albums', 'artists', 'playlists', 'genres'] as const;
export const OFFLINE_FILTERS = ['all', 'songs', 'albums', 'artists', 'playlists', 'folders'] as const;

export type Filter = string;

// What the server can search. Other chips (genres, folders) have no server search of their own.
const SEARCH_TYPES = ['all', 'songs', 'albums', 'artists', 'playlists'] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];

export const toSearchType = (filter: Filter): SearchType => {
  return SEARCH_TYPES.find((t) => t === filter) ?? 'all';
};

export type TrackHit = Extract<SearchItem, { kind: 'track' }>;
export type AlbumHit = Extract<SearchItem, { kind: 'album' }>;
export type PlaylistHit = Extract<SearchItem, { kind: 'playlist' }>;

/** A playlist result as a playlist, also when it came back album-shaped (title + channel as artist). */
export const asPlaylistHit = (item: PlaylistHit | AlbumHit): PlaylistHit =>
  item.kind === 'playlist'
    ? item
    : {
        kind: 'playlist',
        id: item.id,
        name: item.title,
        owner: item.artist || undefined,
        thumbnail: item.thumbnail,
        trackCount: item.trackCount ?? null,
        downloadedCount: 0,
      };

export type ArtistHit = Extract<SearchItem, { kind: 'artist' }>;

/**
 * A playlist hit can arrive album-shaped (a title with the artist as the owner or channel) or as
 * a plain playlist carrying a name; read whichever is there.
 */
export const playlistTitle = (item: { title?: string; name?: string }): string =>
  'name' in item && item.name
    ? item.name
    : 'title' in item && item.title
      ? item.title
      : i18n.t('library:playlist.fallback');
export const playlistOwner = (item: SearchItem): string =>
  'artist' in item && typeof item.artist === 'string' ? item.artist : '';
export const playlistSubtitle = (pl: Playlist | Album | SearchItem): string => {
  const owner =
    ('owner' in pl && typeof pl.owner === 'string' && pl.owner) ||
    ('artist' in pl && typeof pl.artist === 'string' && pl.artist) ||
    null;
  const count =
    'trackCount' in pl && pl.trackCount != null ? i18n.t('common:count.songs', { count: pl.trackCount }) : null;
  if (owner && count) return i18n.t('search:sub.ownerSongs', { owner, songs: count });
  if (count) return count;
  if (owner) return i18n.t('search:sub.playlistBy', { owner });
  return i18n.t('search:sub.playlist');
};

/** The first of the candidates that is there; the album list wins over a raw first result. */
export const pickTopResult = (...candidates: (SearchItem | undefined)[]): SearchItem | null =>
  candidates.find((item) => item !== undefined) ?? null;

export const chunk = <T>(list: T[], size: number): T[][] => {
  const rows: T[][] = [];
  for (let i = 0; i < list.length; i += size) rows.push(list.slice(i, i + size));
  return rows;
};

export const useDebounced = <T>(value: T, ms: number): T => {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
};
