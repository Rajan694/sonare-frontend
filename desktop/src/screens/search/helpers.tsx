import React from 'react';
import { useTranslation } from 'react-i18next';
import Icon from '../../components/ui/Icon';
import { openCollectionMenu } from '../../components/music/TrackMenu';
import i18n from '../../i18n';
import type { Album, Playlist } from '../../types';
import type { SearchType } from '../../store/searchSlice';

export type ChipFilter = 'all' | SearchType;

export const CHIPS: { id: ChipFilter }[] = [
  { id: 'all' },
  { id: 'songs' },
  { id: 'albums' },
  { id: 'artists' },
  { id: 'playlists' },
];

export const SeeAll = ({ type, onClick }: { type: SearchType; onClick: () => void }) => {
  const { t } = useTranslation(['common', 'search']);
  return (
    <button
      className="text-label-l text-t3 bg-transparent border-0 cursor-pointer hover:text-t1 inline-flex items-center gap-1"
      aria-label={t(`search:seeAll.${type}`)}
      onClick={onClick}
    >
      <span>{t('actions.seeAll')}</span>
      <Icon name="chevron-right" size={14} />
    </button>
  );
};

// A search hit for a playlist comes back album-shaped (`title`, with `artist` as the owner or
// channel); a plain playlist fixture carries a `name`. Read whichever is there.
export const playlistTitle = (pl: Playlist | Album): string =>
  'name' in pl && pl.name ? pl.name : 'title' in pl ? pl.title : i18n.t('search:sub.playlist');
export const playlistSubtitle = (pl: Playlist | Album): string => {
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

/** The "more" menu of an album or playlist result: its songs are fetched when an action needs them. */
export const albumMenu = (album: Album) => (e: React.MouseEvent) =>
  openCollectionMenu({ kind: 'album', id: album.id, title: album.title, raw: album }, e);
export const playlistMenu = (pl: Playlist) => (e: React.MouseEvent) => {
  // A hit can come back album-shaped (title, channel as artist): saving it needs the playlist's name and owner.
  const artist = 'artist' in pl && typeof pl.artist === 'string' ? pl.artist : undefined;
  const raw: Playlist = { ...pl, name: playlistTitle(pl), owner: pl.owner || artist };
  openCollectionMenu({ kind: 'playlist', id: pl.id, title: raw.name, raw }, e);
};
