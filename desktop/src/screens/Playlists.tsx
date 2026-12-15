import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { useModeStore } from '../store/modeContext';
import { useMyPlaylists, useSavedPlaylists, useAuth } from '../api/hooks';
import { useOfflinePlaylists } from '../storage/offlinePlaylists';
import { isAvailableOffline } from '../storage/local';
import { errorText } from '../i18n';
import { requireAccount } from '../api/accountGate';
import { createPlaylistWithPrompt } from '../api/newPlaylist';
import { AiPlaylistDialog } from '../components/ai/AiPlaylistDialog';
import { useAiEnabled } from '../components/ai/useAi';
import Artwork from '../components/music/Artwork';
import Button from '../components/ui/Button';
import { Badge } from '../components/ui/ChipBadge';
import Icon from '../components/ui/Icon';
import { EmptyState } from '../components/ui/EmptyState';
import { SkeletonBlock, SkeletonLine } from '../components/ui/Skeleton';
import { staggerContainer, staggerItem, transition } from '../lib/motion';
import { vinyl } from '../styles/themes/vinyl';
import { brutal } from '../styles/themes/brutal';
import { cn } from '../lib/cn';
import type { Playlist } from '../types';

/** One card shell for pinned, own and saved playlists; only the art, labels and badge differ. */
const PlaylistCard = ({
  to,
  title,
  subtitle,
  badge,
  dimmed = false,
  groupHoverTitle = false,
  art,
}: {
  to: string;
  title: string;
  subtitle: string;
  badge: React.ReactNode;
  dimmed?: boolean;
  groupHoverTitle?: boolean;
  art: React.ReactNode;
}) => (
  <Link
    to={to}
    className={cn(
      'surf2 p-3.5 no-underline text-inherit flex flex-col gap-3 group transition-colors w-full',
      dimmed && 'opacity-60',
    )}
  >
    {art}
    <div className="flex flex-col gap-1 min-w-0">
      <span
        className={cn(
          'text-title-m font-semibold text-t1 truncate',
          groupHoverTitle && 'group-hover:text-acc transition-colors',
        )}
      >
        {title}
      </span>
      <span className="text-body-s text-t2 truncate">{subtitle}</span>
      <div className="mt-1 flex items-center gap-1.5 flex-wrap">{badge}</div>
    </div>
  </Link>
);

const Playlists = () => {
  const { t } = useTranslation(['library', 'common']);
  const { mode } = useModeStore();
  const isOffline = mode === 'offline';
  const { user } = useAuth();
  const navigate = useNavigate();
  const {
    data: playlistsData,
    loading: playlistsLoading,
    error: playlistsError,
    refetch: refetchPlaylists,
  } = useMyPlaylists(!isOffline);
  const {
    data: savedData,
    loading: savedLoading,
    error: savedError,
    refetch: refetchSaved,
  } = useSavedPlaylists(!isOffline);
  const offline = useOfflinePlaylists();

  // Offline: the playlists saved on this device, without asking the server. Online: the
  // server's list.
  const rawPlaylists: Playlist[] = isOffline
    ? offline.playlists.filter((p) => p.id.startsWith('sonare:'))
    : playlistsData?.items || [];
  const savedPlaylists = isOffline ? [] : savedData?.items || [];

  /** What of a playlist can play here: songs on this device, downloaded, or kept from streaming. */
  const onDevice = (id: string): { have: number; total: number } => {
    const songs = offline.songs.get(id) ?? [];
    const total = songs.length || rawPlaylists.find((p) => p.id === id)?.trackCount || 0;
    return { have: songs.filter((t) => isAvailableOffline(t.id)).length, total };
  };

  const playlists = rawPlaylists;

  // Most played is server-only and lives in the account; hide for guests and in Offline Mode
  const showMostPlayed = !isOffline && !!user;
  const totalCount = playlists.length + 1 + (showMostPlayed ? 1 : 0) + savedPlaylists.length;
  // Until the lists arrive the count would only cover the pinned cards ("2 playlists").
  const listsLoading = !isOffline && ((playlistsLoading && !playlistsData) || (savedLoading && !savedData));

  const handleCreatePlaylist = () => requireAccount(t('library:account.createPlaylists'), createPlaylist);
  const aiEnabled = useAiEnabled();
  const [aiOpen, setAiOpen] = React.useState(false);

  // Your own playlists failing (with nothing to show) takes the page; Retry reloads both lists.
  // Saved playlists failing alone gets a strip above the grid instead (below).
  const reloadLists = () => {
    refetchPlaylists();
    refetchSaved();
  };
  const savedFailed = !isOffline && !!savedError && !savedData && !savedLoading;
  const failedList = playlistsError && !playlistsData ? playlistsError : null;
  if (failedList && !isOffline && !playlistsLoading) {
    return (
      <div className="flex items-center justify-center h-full p-8">
        <EmptyState
          icon="playlist"
          title={t('library:error.couldNotLoadPlaylists')}
          description={errorText(failedList, t('library:error.couldNotLoadPlaylists'))}
          action={
            <Button variant="out" size="sm" icon="sync" onClick={reloadLists}>
              {t('common:actions.retry')}
            </Button>
          }
        />
      </div>
    );
  }

  const createPlaylist = async () => {
    const created = await createPlaylistWithPrompt();
    if (created) navigate(`/playlist/${created.id}`);
  };

  const artVariants = ['a1', 'a5', 'a3', 'a6', 'a2', 'a4', 'a7', 'a8', 'a9', 'a10', 'a11', 'a12'] as const;

  return (
    <motion.div
      className="@container flex flex-col gap-6 p-4 @[480px]:p-8 pb-8 overflow-auto h-full"
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
    >
      {/* Header section */}
      <motion.div
        className="flex flex-col @[480px]:flex-row @[480px]:items-center justify-between gap-4"
        variants={staggerItem}
        transition={transition.normal}
      >
        <div className="flex flex-col gap-1">
          <h1 className="text-display-m text-t1 font-semibold">{t('library:playlist.title')}</h1>
          <span className="text-body-m text-t2">
            {listsLoading
              ? t('library:playlist.loading')
              : isOffline
                ? t('library:playlist.countOnDevice', { count: totalCount })
                : t('library:playlist.countInCollection', { count: totalCount })}
          </span>
        </div>
        <div className="flex items-center gap-2.5">
          {!isOffline && aiEnabled && (
            <Button variant="out" icon="sparkles" onClick={() => setAiOpen(true)}>
              {t('library:ai.title')}
            </Button>
          )}
          {!isOffline && (
            <Button variant="acc" icon="plus" onClick={handleCreatePlaylist}>
              {t('library:playlist.new')}
            </Button>
          )}
        </div>
      </motion.div>

      {/* Guest banner if unauthenticated and online */}
      {!user && !isOffline && (
        <motion.div className="onstrip" variants={staggerItem} transition={transition.normal}>
          <Icon name="info" size={16} className="text-acc flex-none" />
          <span className="flex flex-col grow min-w-0 gap-px">
            <span className="text-label-l text-acc">{t('library:account.createAndSync')}</span>
            <span className="text-body-s text-t2">{t('library:account.organizeLibrary')}</span>
          </span>
          <Button variant="acc" size="sm" to="/signin" state={{ mode: 'signup' }}>
            {t('library:account.create')}
          </Button>
          <Button variant="out" size="sm" to="/signin" state={{ mode: 'signin' }}>
            {t('library:account.signIn')}
          </Button>
        </motion.div>
      )}

      {savedFailed && (
        <motion.div className="onstrip" role="alert" variants={staggerItem} transition={transition.normal}>
          <Icon name="info" size={16} className="text-red flex-none" />
          <span className="flex flex-col grow min-w-0 gap-px">
            <span className="text-label-l text-t1">{t('library:error.couldNotLoadSavedPlaylists')}</span>
            <span className="text-body-s text-t2">{errorText(savedError, '')}</span>
          </span>
          <Button variant="out" size="sm" icon="sync" onClick={refetchSaved}>
            {t('common:actions.retry')}
          </Button>
        </motion.div>
      )}

      {/* Responsive Grid of Playlist Cards */}
      <motion.div
        className="grid grid-cols-2 @[640px]:grid-cols-3 @[960px]:grid-cols-4 @[1200px]:grid-cols-5 gap-4 pt-2"
        variants={staggerItem}
        transition={transition.normal}
      >
        {/* Liked Songs Card (Always First) */}
        <PlaylistCard
          to="/library?view=favourites"
          title={t('library:library.liked')}
          subtitle={t('library:playlist.auto')}
          badge={<Badge>{t('library:badge.favourites')}</Badge>}
          art={
            <div
              className={cn(
                'aspect-square w-full rounded-lg bg-gradient-to-br from-liked-a to-liked-b flex items-center justify-center relative overflow-hidden shadow-lg',
                vinyl.likedArt,
                brutal.likedArt,
              )}
            >
              <Icon name="heart" size={36} className="text-acc" />
            </div>
          }
        />

        {/* Most played Card (Pinned Second) */}
        {showMostPlayed && (
          <PlaylistCard
            to="/library?view=most-played"
            title={t('library:library.mostPlayed')}
            subtitle={t('common:nav.mostPlayedSub')}
            badge={<Badge>{t('library:badge.topTracks')}</Badge>}
            art={
              <div className="aspect-square w-full rounded-lg bg-goldbg flex items-center justify-center relative overflow-hidden shadow-lg">
                <Icon name="trending" size={36} className="text-goldtx" />
              </div>
            }
          />
        )}

        {/* User / Catalog Playlists */}
        {playlistsLoading
          ? Array.from({ length: 4 }).map((_, i) => (
              <div key={i} aria-busy="true" className="surf2 p-3.5 flex flex-col gap-3 w-full">
                <SkeletonBlock className="aspect-square w-full rounded-lg" />
                <SkeletonLine className="h-4 w-3/4" />
                <SkeletonLine className="h-3 w-1/2" />
              </div>
            ))
          : playlists.map((playlist, i) => {
              const artVariant = artVariants[i % artVariants.length];
              const device = isOffline ? onDevice(playlist.id) : null;
              const emptyOffline = !!device && device.have === 0;
              return (
                <PlaylistCard
                  key={playlist.id}
                  to={`/playlist/${playlist.id}`}
                  dimmed={emptyOffline}
                  groupHoverTitle
                  title={playlist.name}
                  subtitle={
                    device
                      ? device.have === 0
                        ? t('library:playlist.emptyDevice')
                        : t('library:playlist.songsOnDevice', { have: device.have, count: device.total })
                      : playlist.trackCount
                        ? t('library:playlist.songs', { count: playlist.trackCount })
                        : t('library:playlist.fallback')
                  }
                  badge={
                    playlist.kind === 'local' ? (
                      <Badge variant="local" icon="smartphone" iconSize={8}>
                        {t('library:badge.onDevice')}
                      </Badge>
                    ) : playlist.kind === 'synced' ? (
                      <Badge variant="dl" icon="sync" iconSize={8}>
                        {t('library:badge.synced')}
                      </Badge>
                    ) : (
                      <Badge variant="cloud" icon="cloud" iconSize={8}>
                        {t('library:badge.online')}
                      </Badge>
                    )
                  }
                  art={
                    <div className="aspect-square w-full rounded-lg relative overflow-hidden shadow-lg">
                      <Artwork
                        src={playlist.thumbnail}
                        variant={artVariant}
                        size={240}
                        radius="sm"
                        rings
                        alt={playlist.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  }
                />
              );
            })}
      </motion.div>

      {/* Saved from YouTube Section */}
      {!isOffline && (savedLoading || savedPlaylists.length > 0) && (
        <motion.div className="flex flex-col gap-3 pt-4" variants={staggerItem} transition={transition.normal}>
          <div className="flex items-center gap-2">
            <span className="text-h2 font-semibold text-t1">{t('library:playlist.savedFromYouTube')}</span>
            {savedPlaylists.length > 0 && <span className="text-body-s text-t3">({savedPlaylists.length})</span>}
          </div>
          <div className="grid grid-cols-2 @[640px]:grid-cols-3 @[960px]:grid-cols-4 @[1200px]:grid-cols-5 gap-4">
            {savedLoading
              ? Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} aria-busy="true" className="surf2 p-3.5 flex flex-col gap-3 w-full">
                    <SkeletonBlock className="aspect-square w-full rounded-lg" />
                    <SkeletonLine className="h-4 w-3/4" />
                    <SkeletonLine className="h-3 w-1/2" />
                  </div>
                ))
              : savedPlaylists.map((pl, i) => {
                  const artVariant = artVariants[(playlists.length + i) % artVariants.length];
                  return (
                    <PlaylistCard
                      key={pl.id}
                      to={`/playlist/${pl.id}`}
                      groupHoverTitle
                      title={pl.name}
                      subtitle={
                        pl.owner
                          ? pl.trackCount != null
                            ? `${pl.owner} · ${t('library:playlist.songs', { count: pl.trackCount })}`
                            : pl.owner
                          : pl.trackCount != null
                            ? t('library:playlist.songs', { count: pl.trackCount })
                            : t('library:playlist.youtubePlaylist')
                      }
                      badge={
                        <Badge variant="cloud" icon="cloud" iconSize={8}>
                          {t('library:badge.youtube')}
                        </Badge>
                      }
                      art={
                        <div className="aspect-square w-full rounded-lg relative overflow-hidden shadow-lg">
                          <Artwork
                            src={pl.thumbnail}
                            variant={artVariant}
                            size={240}
                            radius="sm"
                            rings
                            alt={pl.name}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      }
                    />
                  );
                })}
          </div>
        </motion.div>
      )}

      <AiPlaylistDialog open={aiOpen} onClose={() => setAiOpen(false)} />
    </motion.div>
  );
};
export default Playlists;
