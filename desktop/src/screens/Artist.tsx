import React, { useState } from 'react';
import { useParams } from 'react-router-dom';
import { motion } from 'motion/react';
import { CAPS } from '../lib/caps';
import { useTranslation } from 'react-i18next';
import { usePlayerStore } from '../store/playerContext';
import { useArtist, useArtistTopTracks, usePagedList } from '../api/hooks';
import { api, ApiError } from '../api/api';
import { requireAccount } from '../api/accountGate';
import { openTrackMenu } from '../components/music/TrackMenu';
import SongRow from '../components/music/SongRow';
import Artwork, { artVariantAt } from '../components/music/Artwork';
import Button, { IconButton } from '../components/ui/Button';
import Icon from '../components/ui/Icon';
import LoadMore from '../components/ui/LoadMore';
import { EmptyState } from '../components/ui/EmptyState';
import { SkeletonCircle, SkeletonLine, SkeletonRows } from '../components/ui/Skeleton';
import { Card } from '../components/ui/Card';
import { showToast } from '../store/toasts';
import { staggerContainer } from '../lib/motion';
import type { Track, Album } from '../types';
import { errorText } from '../i18n';

const Artist = () => {
  const { t } = useTranslation(['library', 'common']);
  const { id } = useParams();
  const { currentTrack, playTrack, playShuffled } = usePlayerStore();

  const { data: artist, loading: artistLoading, error: artistError, refetch: refetchArtist } = useArtist(id);
  const { data: tracksData, loading: tracksLoading } = useArtistTopTracks(id);
  const {
    items: albums,
    hasMore,
    loadingMore,
    moreError,
    loadMore,
  } = usePagedList<Album>((cursor) => (id ? api.getArtistAlbums(id, cursor) : Promise.resolve({ items: [] })), [id], {
    enabled: !!id,
    cacheKey: 'artistAlbums',
  });

  const [followingOverride, setFollowing] = useState<boolean | null>(null);
  const isFollowing = followingOverride ?? (artist?.following || false);

  const tracks: Track[] = tracksData?.items || [];
  const from = { kind: 'Artist', name: artist?.name ?? t('library:artist.fallback') };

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

  const toggleFollowing = () =>
    requireAccount(t('library:account.followArtists'), async () => {
      if (!id) return;
      const next = !isFollowing;
      setFollowing(next);
      try {
        await api.setArtistFollowing(id, next, artist ?? undefined);
      } catch {
        setFollowing(!next);
        showToast({
          title: next ? t('library:toast.couldNotFollowArtist') : t('library:toast.couldNotUnfollowArtist'),
          action: { label: t('common:actions.retry'), onClick: toggleFollowing },
          icon: 'info',
        });
      }
    });

  if (artistLoading) {
    return (
      <div aria-busy="true" className="flex flex-col p-8 gap-6">
        <div className="flex items-end gap-6 pb-6">
          <SkeletonCircle className="w-[180px] h-[180px]" />
          <div className="flex flex-col gap-4 grow min-w-0">
            <SkeletonLine className="h-4 w-20" />
            <SkeletonLine className="h-10 w-1/2" />
            <SkeletonLine className="h-4 w-1/3" />
          </div>
        </div>
      </div>
    );
  }

  if (artistError || !artist) {
    const notFound = artistError instanceof ApiError && artistError.status === 404;
    return (
      <div className="flex items-center justify-center h-full p-8">
        <EmptyState
          icon="mic"
          title={notFound ? t('library:error.artistNotFound') : t('library:error.couldNotLoadArtist')}
          description={
            artistError
              ? errorText(artistError, t('library:error.couldNotLoadArtist'))
              : t('library:error.couldNotLoadArtist')
          }
          action={
            notFound ? (
              <Button variant="acc" to="/home">
                {t('library:artist.backHome')}
              </Button>
            ) : (
              <Button variant="out" size="sm" icon="sync" onClick={refetchArtist}>
                {t('common:actions.retry')}
              </Button>
            )
          }
        />
      </div>
    );
  }

  const isLocalArtist = CAPS.localLibrary && !!artist.localTrackCount;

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
          src={artist.thumbnail || (id ? `/api/v1/artists/${id}/artwork?size=300` : undefined)}
          alt={artist.name}
          variant="a5"
          size={184}
          radius="circ"
          rings
          className="shadow-2xl flex-none mx-auto @[480px]:mx-0"
        />
        <div className="flex flex-col gap-3 grow min-w-0 text-center @[480px]:text-left">
          <span className="text-overline text-t3 uppercase font-semibold">
            {isLocalArtist ? t('library:artist.sectionOnDevice') : t('library:artist.section')}
          </span>
          <h1 className="text-display-m @[720px]:text-display text-t1 font-semibold truncate">{artist.name}</h1>
          <span className="text-body-m text-t2 truncate">
            {artist.albumCount ? t('library:artist.albumsCount', { count: artist.albumCount }) : ''}
            {artist.localTrackCount
              ? `${artist.albumCount ? ' · ' : ''}${t('library:artist.localSongs', { count: artist.localTrackCount })}`
              : ''}
          </span>

          <div className="flex items-center justify-center @[480px]:justify-start gap-3 mt-1 flex-wrap">
            <button
              className="playbtn playbtn-56 flex-none"
              aria-label={t('library:artist.play')}
              onClick={handlePlayAll}
              disabled={tracks.length === 0}
            >
              <Icon name="play" size={24} />
            </button>
            <Button variant="out" size="lg" icon="shuffle" onClick={handleShuffle} disabled={tracks.length === 0}>
              {t('common:actions.shuffle')}
            </Button>
            <Button variant={isFollowing ? 'solid' : 'out'} size="lg" onClick={toggleFollowing}>
              {isFollowing ? t('library:artist.following') : t('library:artist.follow')}
            </Button>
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

      {/* Popular Tracks & About Side-by-Side (or stacked on mobile) */}
      <div className="flex flex-col gap-8 px-4 @[480px]:px-8 pb-8 relative">
        <div className="grid grid-cols-1 @[840px]:grid-cols-[minmax(0,1fr)_300px] gap-8 items-start">
          {/* Popular list column with its own @container */}
          <div className="@container flex flex-col gap-3 min-w-0">
            <span className="text-h2 text-t1 font-semibold">{t('library:artist.popular')}</span>
            {tracksLoading ? (
              <SkeletonRows count={5} className="pt-2" />
            ) : tracks.length === 0 ? (
              <EmptyState
                icon="music"
                title={t('library:artist.noTracks')}
                description={t('library:artist.noTracksDesc')}
              />
            ) : (
              <motion.div
                className="flex flex-col gap-0.5"
                variants={staggerContainer}
                initial="hidden"
                animate="visible"
              >
                {tracks.slice(0, 5).map((track: Track, i: number) => (
                  <SongRow
                    key={track.id}
                    track={track}
                    index={i + 1}
                    isActive={currentTrack?.id === track.id}
                    onClick={() => playTrack(track, tracks, from)}
                  />
                ))}
              </motion.div>
            )}
          </div>

          {/* About Card: only render if artist has local track counts */}
          {CAPS.localLibrary && !!artist.localTrackCount && (
            <div className="flex flex-col gap-3">
              <span className="text-h2 text-t1 font-semibold">{t('library:artist.about')}</span>
              <div className="surf flex flex-col gap-3 p-5 rounded-xl">
                <div className="flex items-center justify-between">
                  <span className="text-body-s text-t3">{t('library:artist.onThisDevice')}</span>
                  <span className="text-mono-s text-goldtx">
                    {t('library:artist.songCount', { count: artist.localTrackCount })}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Albums Shelf */}
        {albums.length > 0 && (
          <div className="flex flex-col gap-3.5">
            <div className="shead">
              <span className="text-h2 text-t1 font-semibold">{t('library:artist.albums')}</span>
            </div>
            <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2">
              {albums.map((album: Album, i: number) => (
                <Card
                  key={album.id}
                  title={album.title}
                  subtitle={album.year ? String(album.year) : t('library:album.fallback')}
                  artVariant={artVariantAt(i)}
                  thumbnail={album.thumbnail || `/api/v1/albums/${album.id}/artwork?size=140`}
                  to={`/album/${album.id}`}
                />
              ))}
            </div>
            {hasMore && <LoadMore loading={loadingMore} error={moreError} onClick={loadMore} />}
          </div>
        )}
      </div>
    </div>
  );
};
export default Artist;
