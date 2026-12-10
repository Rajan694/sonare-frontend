import React, { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { CAPS } from '../lib/caps';
import { useTranslation } from 'react-i18next';
import { useModeStore } from '../store/modeContext';
import { usePlayerStore } from '../store/playerContext';
import {
  usePlaylist,
  usePlaylistTracks,
  useAuth,
  useSavedPlaylists,
  usePagedList,
  notifyPlaylistsChanged,
} from '../api/hooks';
import { saveOfflinePlaylistSongs, useOfflinePlaylists } from '../storage/offlinePlaylists';
import { localLibrary } from '../storage/local';
import { errorText } from '../i18n';
import { api, ApiError } from '../api/api';
import { requireAccount } from '../api/accountGate';
import { showToast } from '../store/toasts';
import { openTrackMenu } from '../components/music/TrackMenu';
import DownloadButton from '../components/music/DownloadButton';
import SongRow, { SongTableHeader } from '../components/music/SongRow';
import Artwork, { playlistArtwork } from '../components/music/Artwork';
import Button, { IconButton } from '../components/ui/Button';
import Icon from '../components/ui/Icon';
import LoadMore from '../components/ui/LoadMore';
import { EmptyState } from '../components/ui/EmptyState';
import { staggerContainer } from '../lib/motion';
import { cn } from '../lib/cn';
import { listMs } from '../../../shared/player/queueTime';
import { roughDuration } from '../lib/format';
import type { Track } from '../types';

const PlaylistDetail = () => {
  const { t } = useTranslation(['library', 'common']);
  const { id: rawId } = useParams();
  const { mode } = useModeStore();
  const isOffline = mode === 'offline';
  const { currentTrack, playTrack, playShuffled } = usePlayerStore();
  const navigate = useNavigate();
  const { user } = useAuth();

  const id = rawId || '';
  // A YouTube playlist can be saved to the library; it is kept like an album (Library → Albums).
  // Its songs come in pages; the user's own playlists always come whole.
  const isYouTube = id.startsWith('yt:');
  const isOwnId = id.startsWith('sonare:');
  // Offline, an own playlist comes from what this device saved (audit I7), never the server.
  const offlineOwn = isOffline && isOwnId;
  const offline = useOfflinePlaylists();
  const serverId = offlineOwn ? undefined : id;
  const {
    data: playlist,
    loading: playlistLoading,
    error: playlistError,
    refetch: refetchPlaylist,
  } = usePlaylist(serverId);
  const {
    data: tracksData,
    loading: ownTracksLoading,
    refetch: refetchTracks,
  } = usePlaylistTracks(serverId, undefined, !isYouTube);
  const {
    items: pagedTracks,
    loading: pagedLoading,
    hasMore,
    loadingMore,
    moreError,
    loadMore,
  } = usePagedList<Track>((cursor) => api.getPlaylistTracks(id, cursor), [id], { enabled: !!id && isYouTube });

  const offlineMeta = offlineOwn ? offline.playlists.find((p) => p.id === id) : undefined;
  const info = playlist ?? offlineMeta ?? null;
  const offlineSongs = offlineOwn ? (offline.songs.get(id) ?? []) : [];
  const playableSongs = offlineSongs.filter((t) => localLibrary.localIdFor(t.id) !== null);
  const needsInternet = offlineSongs.length - playableSongs.length;

  // Keep this playlist's songs for Offline Mode once the server answers (audit I7).
  useEffect(() => {
    if (isOwnId && !offlineOwn && tracksData && playlist) {
      saveOfflinePlaylistSongs(id, tracksData.items, playlist.updatedAt);
    }
  }, [isOwnId, offlineOwn, id, tracksData, playlist]);

  const isOwn = info?.kind === 'local' || (!!user && info?.kind === 'synced');
  // No editing offline: reorder, remove and Add songs all need the server.
  const canEdit = isOwn && !offlineOwn;
  const { data: savedPlaylists } = useSavedPlaylists();
  const [savedOverride, setSavedOverride] = useState<boolean | null>(null);
  const saved = savedOverride ?? !!savedPlaylists?.items.some((p) => p.id === id);
  const toggleSaved = () =>
    requireAccount(t('library:account.savePlaylists'), async () => {
      const next = !saved;
      setSavedOverride(next);
      try {
        await api.setPlaylistFavourite(id, next, info ?? undefined);
        notifyPlaylistsChanged();
        showToast({
          title: next ? t('library:toast.savedToLibrary') : t('library:toast.removedFromLibrary'),
          description: info?.name,
          icon: next ? 'check' : 'trash',
        });
      } catch {
        setSavedOverride(!next);
        showToast({
          title: next ? t('library:toast.couldNotSavePlaylist') : t('library:toast.couldNotRemovePlaylist'),
          icon: 'info',
        });
      }
    });

  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const [localTracks, setLocalTracks] = useState<Track[] | null>(null);

  const tracks = localTracks ?? (isYouTube ? pagedTracks : offlineOwn ? playableSongs : (tracksData?.items ?? []));
  const tracksLoading = isYouTube ? pagedLoading : offlineOwn ? false : ownTracksLoading;
  const from = { kind: 'Playlist', name: info?.name ?? t('library:playlist.fallback') };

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

  const removeAt = async (index: number) => {
    if (!id || !canEdit) return;
    const removed = tracks[index];
    if (!removed) return;
    const nextTracks = tracks.filter((_, i) => i !== index);
    setLocalTracks(nextTracks);
    try {
      await api.removeTracksFromPlaylist(id, { index });
      notifyPlaylistsChanged();
      showToast({
        title: t('library:toast.removedFromPlaylist'),
        description: removed.title,
        icon: 'trash',
      });
    } catch {
      setLocalTracks(null);
      refetchTracks();
      showToast({ title: t('library:toast.couldNotRemoveSong'), icon: 'info' });
    }
  };

  const reorder = async (from: number, to: number) => {
    if (!id || !canEdit || from === to) return;
    const nextTracks = [...tracks];
    const [moved] = nextTracks.splice(from, 1);
    nextTracks.splice(to, 0, moved);
    setLocalTracks(nextTracks);
    try {
      await api.reorderPlaylistTracks(id, { from, to });
      notifyPlaylistsChanged();
    } catch {
      setLocalTracks(null);
      refetchTracks();
      showToast({ title: t('library:toast.couldNotReorderSongs'), icon: 'info' });
    }
  };

  if (playlistLoading && !playlist) {
    return (
      <div className="flex flex-col p-8 gap-6 animate-pulse">
        <div className="flex items-end gap-6 pb-6">
          <div className="w-[184px] h-[184px] bg-s4 rounded-xl" />
          <div className="flex flex-col gap-4 grow">
            <div className="h-4 bg-s4 rounded w-20" />
            <div className="h-10 bg-s4 rounded w-1/2" />
            <div className="h-4 bg-s4 rounded w-1/3" />
          </div>
        </div>
      </div>
    );
  }

  if (playlistError) {
    const notFound = playlistError instanceof ApiError && playlistError.status === 404;
    return (
      <div className="flex items-center justify-center h-full p-8">
        <EmptyState
          icon="playlist"
          title={notFound ? t('library:error.playlistNotFound') : t('library:error.couldNotLoadPlaylist')}
          description={errorText(playlistError, t('library:error.couldNotLoadPlaylist'))}
          action={
            notFound ? (
              <Link to="/home" className="btn btn-acc">
                {t('common:nav.home')}
              </Link>
            ) : (
              <Button variant="out" size="sm" icon="sync" onClick={refetchPlaylist}>
                {t('common:actions.retry')}
              </Button>
            )
          }
        />
      </div>
    );
  }

  if (!info) {
    return (
      <div className="flex items-center justify-center h-full p-8">
        <EmptyState
          icon="playlist"
          title={t('library:error.playlistNotFound')}
          description={t('library:error.couldNotLoadPlaylist')}
          action={
            <Link to="/home" className="btn btn-acc">
              {t('common:nav.home')}
            </Link>
          }
        />
      </div>
    );
  }

  const displayName = info.name;
  // The same "3 h 9 min" as the queue and the Android app.
  const totalDurationMs = listMs(tracks);
  const durationStr = totalDurationMs > 0 ? roughDuration(totalDurationMs) : null;
  // While the songs load, the playlist's own count stands in (it said "0 songs" until then).
  const songCount = tracksLoading && tracks.length === 0 ? info.trackCount : tracks.length;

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
          src={
            id
              ? playlistArtwork({ id, thumbnail: info.thumbnail, updatedAt: playlist?.updatedAt }, 300)
              : info.thumbnail
          }
          alt={displayName}
          variant="a1"
          size={184}
          radius="lg"
          rings
          className="shadow-2xl flex-none mx-auto @[480px]:mx-0"
        />
        <div className="flex flex-col gap-3 grow min-w-0 text-center @[480px]:text-left">
          <span className="text-overline text-t3 uppercase font-semibold">
            {info.kind === 'local' ? t('library:playlist.sectionOnDevice') : t('library:playlist.section')}
          </span>
          <h1 className="text-display-m @[720px]:text-display text-t1 font-semibold truncate">{displayName}</h1>
          <span className="text-body-m text-t2 truncate">
            {isOwn ? t('library:playlist.madeByYou') : t('library:playlist.curated')}
            {songCount != null && ` · ${t('library:playlist.songs', { count: songCount })}`}
            {durationStr ? ` · ${durationStr}` : ''}
          </span>
          {needsInternet > 0 && (
            <span className="text-body-s text-gold">
              {t('library:playlist.needsInternet', { count: needsInternet })}
            </span>
          )}

          <div className="flex items-center justify-center @[480px]:justify-start gap-2 flex-wrap">
            {info.kind === 'local' && (
              <span className="badge bg-local inline-flex items-center gap-1">
                <Icon name="smartphone" size={9} />
                <span>{t('library:playlist.onThisDevice')}</span>
              </span>
            )}
            {info.kind === 'synced' && (
              <span className="badge bg-dl inline-flex items-center gap-1">
                <Icon name="sync" size={9} />
                <span>{t('library:playlist.badgeSynced')}</span>
              </span>
            )}
            {CAPS.offlineDownloads && !offlineOwn && info.downloadedCount !== undefined && info.downloadedCount > 0 && (
              <span className="badge bg-neutral">
                {t('library:playlist.downloadedOf', { have: info.downloadedCount, total: tracks.length })}
              </span>
            )}
          </div>

          <div className="flex items-center justify-center @[480px]:justify-start gap-3 mt-1 flex-wrap">
            <button
              className="playbtn playbtn-56 flex-none"
              aria-label={t('library:playlist.play')}
              onClick={handlePlayAll}
              disabled={tracks.length === 0}
            >
              <Icon name="play" size={24} />
            </button>
            <Button variant="out" size="lg" icon="shuffle" onClick={handleShuffle} disabled={tracks.length === 0}>
              {t('common:actions.shuffle')}
            </Button>
            <DownloadButton tracks={tracks} offline={isOffline} />
            {isYouTube && !isOwn && (
              <IconButton
                icon="heart"
                label={saved ? t('library:playlist.removeFromLibrary') : t('library:playlist.saveToLibrary')}
                size={44}
                bordered
                active={saved}
                onClick={toggleSaved}
              />
            )}
            {canEdit && (
              <Button
                variant="out"
                size="lg"
                icon="plus"
                onClick={() => navigate(`/search?addTo=${encodeURIComponent(id)}`)}
              >
                {t('library:playlist.addSongs')}
              </Button>
            )}
            <IconButton
              icon="more"
              label={t('library:row.more')}
              size={44}
              bordered
              disabled={tracks.length === 0 && !canEdit}
              onClick={(e) => openTrackMenu(tracks, e, canEdit ? { id, name: displayName } : undefined)}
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
        ) : tracks.length === 0 ? (
          <EmptyState
            icon="music"
            title={offlineOwn ? t('library:playlist.emptyDevice') : t('library:playlist.empty')}
            description={offlineOwn ? t('library:playlist.onDeviceDesc') : t('library:playlist.emptyDesc')}
          />
        ) : (
          <>
            <motion.div
              className="flex flex-col gap-0.5"
              variants={staggerContainer}
              initial="hidden"
              animate="visible"
            >
              {tracks.map((track, i) => {
                const row = (
                  <SongRow
                    key={track.id}
                    track={track}
                    index={i + 1}
                    isActive={currentTrack?.id === track.id}
                    onClick={() => playTrack(track, tracks, from)}
                    onRemove={canEdit ? () => void removeAt(i) : undefined}
                  />
                );
                if (!canEdit) return row;
                return (
                  <div
                    key={track.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = 'move';
                      setDragFrom(i);
                    }}
                    onDragOver={(e) => {
                      if (dragFrom === null) return;
                      e.preventDefault();
                      setDropAt(i);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragFrom !== null) void reorder(dragFrom, i);
                      setDragFrom(null);
                      setDropAt(null);
                    }}
                    onDragEnd={() => {
                      setDragFrom(null);
                      setDropAt(null);
                    }}
                    className={cn(
                      'flex items-center gap-1 rounded border-t-2 border-transparent',
                      dragFrom === i && 'opacity-40',
                      dropAt === i && dragFrom !== i && 'border-acc',
                    )}
                  >
                    <span className="flex-none text-t4 cursor-grab px-1 select-none" aria-hidden>
                      <Icon name="menu" size={14} />
                    </span>
                    <div className="grow min-w-0">
                      <SongRow
                        track={track}
                        index={i + 1}
                        isActive={currentTrack?.id === track.id}
                        onClick={() => playTrack(track, tracks, from)}
                        onRemove={canEdit ? () => void removeAt(i) : undefined}
                      />
                    </div>
                  </div>
                );
              })}
            </motion.div>
            {isYouTube && hasMore && <LoadMore loading={loadingMore} error={moreError} onClick={loadMore} />}
          </>
        )}
      </div>
    </div>
  );
};
export default PlaylistDetail;
