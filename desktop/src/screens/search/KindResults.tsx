import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import SongRow, { SongTableHeader } from '../../components/music/SongRow';
import Artwork, { artVariantAt } from '../../components/music/Artwork';
import { Card } from '../../components/ui/Card';
import LoadMore from '../../components/ui/LoadMore';
import type { Album, Artist, Playlist, Track } from '../../types';
import { albumMenu, playlistMenu, playlistSubtitle, playlistTitle } from './helpers';
import type { ChipFilter } from './helpers';

export interface KindResultsProps {
  activeChip: ChipFilter;
  combinedTracks: Track[];
  serverItems: unknown[];
  currentTrackId?: string;
  handlePlay: (track: Track) => void;
  addTo: string | null;
  onAdd: (track: Track) => void;
  added: Set<string>;
  canLoadMore: boolean;
  loadingMore: boolean;
  loadMoreError: string | null;
  onLoadMore: () => void;
}

export const KindResults = ({
  activeChip,
  combinedTracks,
  serverItems,
  currentTrackId,
  handlePlay,
  addTo,
  onAdd,
  added,
  canLoadMore,
  loadingMore,
  loadMoreError,
  onLoadMore,
}: KindResultsProps) => {
  const { t } = useTranslation(['search', 'common', 'library']);
  if (activeChip === 'songs')
    return (
      <>
        <div className="flex flex-col gap-2">
          <SongTableHeader />
          {combinedTracks.map((track, i) => (
            <SongRow
              key={track.id}
              track={track}
              index={i + 1}
              isActive={currentTrackId === track.id}
              onClick={() => handlePlay(track)}
              onAdd={addTo ? () => onAdd(track) : undefined}
              added={added.has(track.id)}
            />
          ))}
        </div>
        {canLoadMore && <LoadMore loading={loadingMore} error={loadMoreError} onClick={onLoadMore} />}
      </>
    );
  if (activeChip === 'albums')
    return (
      <>
        <div className="flex gap-4 flex-wrap pt-2">
          {(serverItems as Album[])
            .filter((item) => 'trackCount' in item)
            .map((album, i) => (
              <Card
                key={album.id}
                title={album.title}
                subtitle={t('sub.albumBy', { artist: album.artist })}
                artVariant={artVariantAt(i)}
                thumbnail={album.thumbnail || `/api/v1/albums/${album.id}/artwork?size=140`}
                to={`/album/${album.id}`}
                onMore={(e) => albumMenu(album)(e)}
              />
            ))}
        </div>
        {canLoadMore && <LoadMore loading={loadingMore} error={loadMoreError} onClick={onLoadMore} />}
      </>
    );
  if (activeChip === 'artists')
    return (
      <>
        <div className="flex gap-4 flex-wrap pt-2">
          {(serverItems as Artist[])
            .filter((item) => 'albumCount' in item || 'following' in item)
            .map((artist, i) => (
              <Link
                key={artist.id}
                to={`/artist/${artist.id}`}
                className="acard w-[160px] no-underline text-inherit flex flex-col items-center text-center p-3 surf2 rounded-lg"
              >
                <Artwork
                  src={artist.thumbnail || `/api/v1/artists/${artist.id}/artwork?size=140`}
                  alt={artist.name}
                  variant={artVariantAt(i)}
                  size={110}
                  radius="circ"
                />
                <span className="text-label-l text-t1 truncate mt-2 w-full">{artist.name}</span>
                <span className="text-label-s text-t3 truncate">{t('sub.artist')}</span>
              </Link>
            ))}
        </div>
        {canLoadMore && <LoadMore loading={loadingMore} error={loadMoreError} onClick={onLoadMore} />}
      </>
    );
  return (
    <>
      <div className="flex gap-4 flex-wrap pt-2">
        {(serverItems as Playlist[])
          .filter((item) => !('durationMs' in item) && !('albumCount' in item))
          .map((pl, i) => (
            <Card
              key={pl.id}
              title={playlistTitle(pl)}
              subtitle={playlistSubtitle(pl)}
              artVariant={artVariantAt(i)}
              thumbnail={pl.thumbnail || `/api/v1/albums/${pl.id}/artwork?size=140`}
              to={`/playlist/${pl.id}`}
              onMore={(e) => playlistMenu(pl)(e)}
            />
          ))}
      </div>
      {canLoadMore && <LoadMore loading={loadingMore} error={loadMoreError} onClick={onLoadMore} />}
    </>
  );
};
