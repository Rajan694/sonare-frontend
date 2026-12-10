import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import SongRow from '../../components/music/SongRow';
import Artwork, { artVariantAt } from '../../components/music/Artwork';
import { openTrackMenu } from '../../components/music/TrackMenu';
import Icon from '../../components/ui/Icon';
import { Badge } from '../../components/ui/ChipBadge';
import Button from '../../components/ui/Button';
import DownloadButton from '../../components/music/DownloadButton';
import { Card } from '../../components/ui/Card';
import type { Album, Artist, Playlist, Track } from '../../types';
import { albumMenu, playlistMenu, playlistSubtitle, playlistTitle, SeeAll } from './helpers';
import type { SearchType } from '../../store/searchSlice';

export interface AllResultsProps {
  topSong?: Track;
  topCollection: { kind: 'album'; item: Album } | { kind: 'playlist'; item: Playlist } | null;
  combinedTracks: Track[];
  artistHits: Artist[];
  albumHits: Album[];
  playlistHits: Playlist[];
  currentTrackId?: string;
  handlePlay: (track: Track) => void;
  addTo: string | null;
  onAdd: (track: Track) => void;
  added: Set<string>;
  seeAll: (type: SearchType) => void;
  downloadsHas: (id: string) => boolean;
  isOnline: boolean;
  onGoOnline: () => void;
}

export const AllResults = ({
  topSong,
  topCollection,
  combinedTracks,
  artistHits,
  albumHits,
  playlistHits,
  currentTrackId,
  handlePlay,
  addTo,
  onAdd,
  added,
  seeAll,
  downloadsHas,
  isOnline,
  onGoOnline,
}: AllResultsProps) => {
  const { t } = useTranslation(['search', 'common', 'library']);
  return (
    <div className="flex flex-col gap-8">
      {/* Top result and Songs, both from the songs search */}
      {(topSong || topCollection || combinedTracks.length > 0) && (
        <div className="grid grid-cols-1 @4xl:grid-cols-[360px_minmax(0,1fr)] gap-7 items-start">
          {topSong ? (
            <div className="flex flex-col gap-3">
              <span className="text-overline text-t3 uppercase font-semibold">{t('topResult')}</span>
              <div className="surf flex flex-col gap-4 p-5 rounded-xl" onContextMenu={(e) => openTrackMenu(topSong, e)}>
                <Artwork
                  src={topSong.thumbnail || `/api/v1/albums/${topSong.albumId}/artwork?size=240`}
                  alt={topSong.title}
                  variant="a2"
                  size={168}
                  radius="md"
                  className="shadow-xl"
                />
                <div className="flex flex-col gap-1.5">
                  <span className="text-title-l text-t1 font-semibold">{topSong.title}</span>
                  <span className="text-body-m text-t2">
                    {topSong.album
                      ? t('sub.songByAlbum', { artist: topSong.artist, album: topSong.album })
                      : t('sub.songBy', { artist: topSong.artist })}
                  </span>
                  <div className="flex items-center gap-2 mt-1">
                    {topSong.source === 'local' || downloadsHas(topSong.id) ? (
                      <Badge variant="local" icon="smartphone" iconSize={9}>
                        {t('onThisDevice')}
                      </Badge>
                    ) : (
                      <Badge variant="cloud" icon="cloud" iconSize={9}>
                        {t('needsInternet')}
                      </Badge>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2.5 mt-2">
                  <button
                    className="playbtn playbtn-48"
                    aria-label={t('playTrack', { title: topSong.title })}
                    onClick={() => handlePlay(topSong)}
                  >
                    <Icon name="play" size={21} />
                  </button>
                  <DownloadButton tracks={[topSong]} offline={!isOnline} />
                  <button
                    className="ib ib-32 text-t2 hover:text-t1"
                    aria-label={t('moreOptions', { title: topSong.title })}
                    onClick={(e) => openTrackMenu(topSong, e)}
                  >
                    <Icon name="more" size={16} />
                  </button>
                </div>
              </div>
            </div>
          ) : topCollection ? (
            <div className="flex flex-col gap-3">
              <span className="text-overline text-t3 uppercase font-semibold">{t('topResult')}</span>
              <div
                className="surf flex flex-col gap-4 p-5 rounded-xl cursor-pointer"
                onContextMenu={(e) =>
                  (topCollection.kind === 'album'
                    ? albumMenu(topCollection.item as Album)
                    : playlistMenu(topCollection.item as Playlist))(e)
                }
              >
                <Artwork
                  src={topCollection.item.thumbnail || `/api/v1/albums/${topCollection.item.id}/artwork?size=240`}
                  alt={
                    topCollection.kind === 'album'
                      ? (topCollection.item as Album).title
                      : playlistTitle(topCollection.item as Playlist)
                  }
                  variant="a2"
                  size={168}
                  radius="md"
                  className="shadow-xl"
                />
                <div className="flex flex-col gap-1.5">
                  <Link
                    to={
                      topCollection.kind === 'album'
                        ? `/album/${topCollection.item.id}`
                        : `/playlist/${topCollection.item.id}`
                    }
                    className="text-title-l text-t1 font-semibold no-underline hover:underline"
                  >
                    {topCollection.kind === 'album'
                      ? (topCollection.item as Album).title
                      : playlistTitle(topCollection.item as Playlist)}
                  </Link>
                  <span className="text-body-m text-t2">
                    {topCollection.kind === 'album'
                      ? t('sub.albumBy', { artist: (topCollection.item as Album).artist })
                      : playlistSubtitle(topCollection.item as Playlist)}
                  </span>
                </div>
                <div className="flex items-center gap-2.5 mt-2">
                  <Link
                    to={
                      topCollection.kind === 'album'
                        ? `/album/${topCollection.item.id}`
                        : `/playlist/${topCollection.item.id}`
                    }
                    className="playbtn playbtn-48 no-underline"
                    aria-label={
                      topCollection.kind === 'album'
                        ? t('openTrack', { title: (topCollection.item as Album).title })
                        : t('openTrack', { title: playlistTitle(topCollection.item as Playlist) })
                    }
                  >
                    <Icon name="play" size={21} />
                  </Link>
                  <button
                    className="ib ib-32 text-t2 hover:text-t1"
                    aria-label={
                      topCollection.kind === 'album'
                        ? t('moreOptions', { title: (topCollection.item as Album).title })
                        : t('moreOptions', { title: playlistTitle(topCollection.item as Playlist) })
                    }
                    onClick={(e) =>
                      (topCollection.kind === 'album'
                        ? albumMenu(topCollection.item as Album)
                        : playlistMenu(topCollection.item as Playlist))(e)
                    }
                  >
                    <Icon name="more" size={16} />
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {combinedTracks.length > 0 && (
            <div className="@container flex flex-col gap-3 min-w-0">
              <div className="flex items-baseline justify-between">
                <span className="text-overline text-t3 uppercase font-semibold">{t('chips.songs')}</span>
                <SeeAll type="songs" onClick={() => seeAll('songs')} />
              </div>
              <div className="flex flex-col gap-0.5">
                {combinedTracks.slice(0, 4).map((track, i) => (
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
            </div>
          )}
        </div>
      )}

      {artistHits.length > 0 && (
        <div className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between">
            <span className="text-overline text-t3 uppercase font-semibold">{t('chips.artists')}</span>
            <SeeAll type="artists" onClick={() => seeAll('artists')} />
          </div>
          <div className="flex items-center gap-6 overflow-x-auto pb-2">
            {artistHits.map((artist, i) => (
              <Link
                key={artist.id}
                to={`/artist/${artist.id}`}
                className="flex flex-col items-center gap-2 w-[92px] flex-none text-center no-underline text-inherit"
              >
                <Artwork
                  src={artist.thumbnail || `/api/v1/artists/${artist.id}/artwork?size=140`}
                  alt={artist.name}
                  variant={artVariantAt(i)}
                  size={92}
                  radius="circ"
                />
                <span className="text-label-m text-t1 truncate w-full">{artist.name}</span>
                <span className="text-label-s text-t3">{t('sub.artist')}</span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {albumHits.length > 0 && (
        <div className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between">
            <span className="text-overline text-t3 uppercase font-semibold">{t('chips.albums')}</span>
            <SeeAll type="albums" onClick={() => seeAll('albums')} />
          </div>
          <div className="flex gap-4 flex-wrap">
            {albumHits.map((album, i) => (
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
        </div>
      )}

      {playlistHits.length > 0 && (
        <div className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between">
            <span className="text-overline text-t3 uppercase font-semibold">{t('chips.playlists')}</span>
            <SeeAll type="playlists" onClick={() => seeAll('playlists')} />
          </div>
          <div className="flex gap-4 flex-wrap">
            {playlistHits.map((pl, i) => (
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
        </div>
      )}

      {/* Offline Notice at the bottom (matching D04 Not on this device) */}
      {!isOnline && (
        <div className="surf flex flex-col @[600px]:flex-row @[600px]:items-center justify-between gap-4 p-5 rounded-xl border border-ln">
          <div className="flex items-center gap-3.5">
            <span className="icobox flex-none">
              <Icon name="cloud" size={18} />
            </span>
            <div className="flex flex-col gap-0.5">
              <span className="text-body-l text-t1 font-medium">{t('notOnThisDevice')}</span>
              <span className="text-body-s text-t3">{t('goOnlineCatalog')}</span>
            </div>
          </div>
          <Button variant="acc" size="sm" icon="cloud" onClick={onGoOnline}>
            {t('goOnline')}
          </Button>
        </div>
      )}
    </div>
  );
};
