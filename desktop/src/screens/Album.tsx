import React, { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { useModeStore } from '../store/modeContext';
import { useTranslation } from 'react-i18next';
import { usePlayerStore } from '../store/playerContext';
import { useAlbum, usePagedList, useLibraryAlbums } from '../api/hooks';
import { api, ApiError } from '../api/api';
import { requireAccount } from '../api/accountGate';
import { openTrackMenu } from '../components/music/TrackMenu';
import DownloadButton from '../components/music/DownloadButton';
import SongRow, { SongTableHeader } from '../components/music/SongRow';
import Artwork from '../components/music/Artwork';
import Button, { IconButton } from '../components/ui/Button';
import Icon from '../components/ui/Icon';
import LoadMore from '../components/ui/LoadMore';
import { EmptyState } from '../components/ui/EmptyState';
import { showToast } from '../store/toasts';
import { staggerContainer } from '../lib/motion';
import { listMs } from '../../../shared/player/queueTime';
import { roughDuration } from '../lib/format';
import type { Track } from '../types';
import { errorText } from '../i18n';

const Album = () => {
  const { t } = useTranslation(['library', 'common']);
  const { id } = useParams();
  const { mode } = useModeStore();
  const { currentTrack, playTrack, playShuffled } = usePlayerStore();
  const isOffline = mode === 'offline';

  const { data: album, loading: albumLoading, error: albumError, refetch: refetchAlbum } = useAlbum(id);
  const {
    items: tracks,
    loading: tracksLoading,
    hasMore,
    loadingMore,
    moreError,
    loadMore,
  } = usePagedList<Track>((cursor) => (id ? api.getAlbumTracks(id, cursor) : Promise.resolve({ items: [] })), [id], {
    enabled: !!id,
  });
  const { data: savedAlbums } = useLibraryAlbums();
  const [favouriteOverride, setFavourite] = useState<boolean | null>(null);
  const favourite = favouriteOverride ?? !!savedAlbums?.items.some((a) => a.id === id);

  const from = { kind: 'Album', name: album?.title ?? t('library:album.fallback') };

  const handlePlayAll = () => {
    if (tracks.length > 0) {
      playTrack(tracks[0], tracks, from);
    }
  };

  const handleShuffle = () => {
    if (tracks.length > 0) {
      playShuffled(tracks, from);
    }
  };

  const toggleFavourite = () =>
    requireAccount(t('library:account.saveAlbums'), async () => {
      if (!id) return;
      const next = !favourite;
      setFavourite(next);
      try {
        await api.setAlbumFavourite(id, next, album ?? undefined);
      } catch {
        setFavourite(!next);
        showToast({
          title: next ? t('library:toast.couldNotSaveAlbum') : t('library:toast.couldNotRemoveAlbum'),
          action: { label: t('common:actions.retry'), onClick: toggleFavourite },
          icon: 'info',
        });
      }
    });

  if (albumLoading) {
    return (
      <div className="flex flex-col p-8 gap-6 animate-pulse">
        <div className="flex items-end gap-6 pb-6">
          <div className="w-[200px] h-[200px] bg-s4 rounded-xl" />
          <div className="flex flex-col gap-4 grow">
            <div className="h-4 bg-s4 rounded w-20" />
            <div className="h-10 bg-s4 rounded w-1/2" />
            <div className="h-4 bg-s4 rounded w-1/3" />
          </div>
        </div>
      </div>
    );
  }

  if (albumError || !album) {
    const notFound = albumError instanceof ApiError && albumError.status === 404;
    return (
      <div className="flex items-center justify-center h-full p-8">
        <EmptyState
          icon="disc"
          title={notFound ? t('library:error.albumNotFound') : t('library:error.couldNotLoadAlbum')}
          description={
            albumError
              ? errorText(albumError, t('library:error.couldNotLoadAlbum'))
              : t('library:error.couldNotLoadAlbum')
          }
          action={
            notFound ? (
              <Link to="/home" className="btn btn-acc">
                {t('library:album.backHome')}
              </Link>
            ) : (
              <Button variant="out" size="sm" icon="sync" onClick={refetchAlbum}>
                {t('common:actions.retry')}
              </Button>
            )
          }
        />
      </div>
    );
  }

  // The same "3 h 9 min" as the queue and the Android app.
  const totalDurationMs = listMs(tracks);
  const durationStr = totalDurationMs > 0 ? roughDuration(totalDurationMs) : null;

  const isLocalAlbum = album.source === 'local' || tracks.every((t) => t.source === 'local');

  return (
    <div className="@container flex flex-col overflow-auto h-full relative">
      {/* Artwork-derived ambient blurred background */}
      <div className="ambient h-[340px] pointer-events-none" aria-hidden>
        <i className="bg-acc w-[460px] h-[460px] -left-[100px] -top-[200px] opacity-25" />
        <i className="bg-s3 w-[380px] h-[380px] left-[260px] -top-[160px] opacity-20" />
      </div>

      {/* Hero Header */}
      <div className="relative flex flex-col @[480px]:flex-row @[480px]:items-end gap-6 p-6 @[480px]:p-8 pb-6">
        <Artwork
          src={album.thumbnail || (id ? `/api/v1/albums/${id}/artwork?size=300` : undefined)}
          alt={album.title}
          variant="a1"
          size={184}
          radius="lg"
          rings
          className="shadow-2xl flex-none mx-auto @[480px]:mx-0"
        />
        <div className="flex flex-col gap-3 grow min-w-0 text-center @[480px]:text-left">
          <span className="text-overline text-t3 uppercase font-semibold">
            {isLocalAlbum ? t('library:album.sectionOnDevice') : t('library:album.section')}
          </span>
          <h1 className="text-display-m @[720px]:text-display text-t1 font-semibold truncate">{album.title}</h1>
          <span className="text-body-m text-t2 truncate">
            {album.artistId ? (
              <Link to={`/artist/${album.artistId}`} className="text-t2 no-underline hover:text-t1 hover:underline">
                {album.artist}
              </Link>
            ) : (
              album.artist
            )}
            {album.year ? ` · ${album.year}` : ''}
            {album.trackCount
              ? ` · ${t('library:album.songs', { count: album.trackCount })}`
              : tracks.length > 0
                ? ` · ${t('library:album.songs', { count: tracks.length })}`
                : ''}
            {durationStr ? ` · ${durationStr}` : ''}
          </span>

          <div className="flex items-center justify-center @[480px]:justify-start gap-2 flex-wrap">
            {isLocalAlbum ? (
              <span className="badge bg-local inline-flex items-center gap-1">
                <Icon name="smartphone" size={9} />
                <span>{t('library:album.onThisDevice')}</span>
              </span>
            ) : (
              <span className="badge bg-cloud inline-flex items-center gap-1">
                <Icon name="cloud" size={9} />
                <span>{t('library:album.needsInternet')}</span>
              </span>
            )}
            {album.genre && <span className="badge bg-neutral">{album.genre}</span>}
          </div>

          <div className="flex items-center justify-center @[480px]:justify-start gap-3 mt-1 flex-wrap">
            <button
              className="playbtn playbtn-56 flex-none"
              aria-label={t('library:album.play')}
              onClick={handlePlayAll}
              disabled={tracks.length === 0}
            >
              <Icon name="play" size={24} />
            </button>
            <Button variant="out" size="lg" icon="shuffle" onClick={handleShuffle} disabled={tracks.length === 0}>
              {t('common:actions.shuffle')}
            </Button>
            <DownloadButton tracks={tracks} offline={isOffline} />
            <IconButton
              icon="heart"
              label={t('library:album.favourite')}
              size={44}
              bordered
              active={favourite}
              onClick={toggleFavourite}
            />
            <IconButton
              icon="more"
              label={t('library:row.more')}
              size={44}
              bordered
              disabled={tracks.length === 0}
              onClick={(e) => openTrackMenu(tracks, e)}
            />
          </div>
        </div>
      </div>

      {/* Track table */}
      <div className="flex flex-col gap-0.5 px-4 @[480px]:px-8 pb-8 relative">
        <SongTableHeader />
        {tracksLoading ? (
          <div className="flex flex-col gap-2 animate-pulse pt-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-14 rounded-[10px] bg-s4" />
            ))}
          </div>
        ) : (
          <>
            <motion.div
              className="flex flex-col gap-0.5"
              variants={staggerContainer}
              initial="hidden"
              animate="visible"
            >
              {tracks.map((track, i) => (
                <SongRow
                  key={track.id}
                  track={track}
                  index={i + 1}
                  isActive={currentTrack?.id === track.id}
                  onClick={() => playTrack(track, tracks, from)}
                />
              ))}
            </motion.div>
            {hasMore && <LoadMore loading={loadingMore} error={moreError} onClick={loadMore} />}
          </>
        )}
      </div>
    </div>
  );
};
export default Album;
