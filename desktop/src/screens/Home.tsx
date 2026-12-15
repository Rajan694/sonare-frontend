import React, { useState } from 'react';
import { motion } from 'motion/react';
import { CAPS } from '../lib/caps';
import { useModeStore } from '../store/modeContext';
import { usePlayerStore } from '../store/playerContext';
import { useTrending, useRecentlyPlayed, useNotPlayedLately, useMostPlayed, useAuth } from '../api/hooks';
import { loadErrorMessage } from '../api/api';
import { useTranslation } from 'react-i18next';
import { useLocalLibrary, resolveLocalRefs } from '../storage/local';
import { useRecentPlays } from '../storage/recentPlays';
import { useSavedStreams } from '../storage/savedStreams';
import Icon from '../components/ui/Icon';
import SongRow, { SongTableHeader } from '../components/music/SongRow';
import { trackArtwork, artVariantAt } from '../components/music/Artwork';
import Button from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Tile } from '../components/ui/Tile';
import { EmptyState } from '../components/ui/EmptyState';
import { SkeletonRows, SkeletonTiles } from '../components/ui/Skeleton';
import { staggerContainer, staggerItem, transition } from '../lib/motion';
import { useLayout } from '../lib/layout';
import { usePlaybackPosition } from '../store/playbackPosition';
import { formatDuration } from '../lib/format';
import { formatLocale } from '../i18n';
import Artwork from '../components/music/Artwork';
import { cn } from '../lib/cn';
import type { Track } from '../types';
import { brutal } from '../styles/themes/brutal';
import { YouMayLike } from '../components/ai/YouMayLike';

const Home = () => {
  const { t } = useTranslation(['home', 'common']);
  const { mode, setMode } = useModeStore();
  const isOnline = mode === 'online';
  const { currentTrack, playTrack, isPlaying, togglePlay } = usePlayerStore();
  const { user } = useAuth();
  const layout = useLayout();

  const {
    data: trendingData,
    loading: trendingLoading,
    error: trendingError,
    refetch: refetchTrending,
  } = useTrending('IN', 20);
  const [allTrending, setAllTrending] = useState(false);
  const [allRecent, setAllRecent] = useState(false);
  const [allSaved, setAllSaved] = useState(false);
  const { data: recentData, error: recentError, refetch: refetchRecent } = useRecentlyPlayed(allRecent ? 50 : 10);
  const { data: notPlayedData, error: notPlayedError } = useNotPlayedLately(20, isOnline);
  const { data: mostPlayedData } = useMostPlayed({ limit: 10 });

  const local = useLocalLibrary();
  const recentPlays = useRecentPlays();
  const trendingTracks = isOnline ? trendingData?.items || [] : local.tracks;
  // Offline, songs streamed here before still play from the stream cache (not ones since downloaded).
  const streamed = useSavedStreams();
  const savedTracks = isOnline ? [] : streamed.filter((t) => !local.downloads.has(t.id));

  const notPlayedTracks =
    isOnline && user && !notPlayedError && notPlayedData?.items ? resolveLocalRefs(notPlayedData.items, local) : [];

  const hasRealRecent = !!(recentData?.items && recentData.items.length > 0);
  const serverRecent = hasRealRecent
    ? resolveLocalRefs(recentData.items, local).filter((t, i, all) => all.findIndex((x) => x.id === t.id) === i)
    : [];

  // Offline, "recent" is what this device actually played: ids from the play log resolved back
  // to the library file or download they came from, newest first.
  const deviceRecent = recentPlays
    .map((play) => {
      const localId = play.id.startsWith('local:') ? play.id : local.downloads.get(play.id);
      return localId ? local.tracks.find((t) => t.id === localId) : savedTracks.find((t) => t.id === play.id);
    })
    .filter((t): t is Track => !!t);

  const recentTracks = isOnline ? serverRecent : deviceRecent;
  const mostPlayed = resolveLocalRefs(mostPlayedData?.items ?? [], local);

  const trendingFailed = isOnline && !!trendingError && trendingTracks.length === 0;
  // Signed in, online, the request failed and there is nothing from an earlier load to show.
  const recentFailed = isOnline && !!user && !!recentError && recentTracks.length === 0;

  const retry = () => {
    refetchTrending();
    refetchRecent();
  };
  const retryButton = (
    <Button variant="out" size="sm" icon="sync" onClick={retry}>
      {t('common:actions.tryAgain')}
    </Button>
  );

  // Quick-access tiles prefer what you last played; a fresh listener gets trending instead.
  const tileSource = recentTracks.length > 0 ? recentTracks : trendingTracks;
  const tiles = tileSource.slice(0, 6).map((t, i) => ({
    title: t.title,
    subtitle: t.artist,
    artVariant: artVariantAt(i),
    to: t.albumId ? `/album/${t.albumId}` : undefined,
    track: t,
  }));

  // Says where the tiles come from: your own plays, else what's popular (or, offline, this device).
  const tilesTitle =
    tileSource === recentTracks
      ? t('tilesTitle.jumpBackIn')
      : isOnline
        ? t('tilesTitle.popularNow')
        : t('tilesTitle.onThisDevice');

  // The shelves skip the songs already shown as tiles above.
  const recentShelf = tileSource === recentTracks ? recentTracks.slice(tiles.length) : recentTracks;
  const tiledIds = new Set(tiles.map((tile) => tile.track.id));
  const trendingShelf = trendingTracks.filter((t) => !tiledIds.has(t.id));
  const trendingCards = trendingShelf.slice(0, allTrending ? undefined : 10).map((t, i) => ({
    id: t.id,
    title: t.title,
    artist: t.artist,
    artVariant: artVariantAt(i + 6),
    to: t.albumId ? `/album/${t.albumId}` : undefined,
    track: t,
  }));

  const handlePlay = (track: Track, queue: Track[]) => {
    playTrack(track, queue);
  };
  // Offline with no songs on the device, Play all plays the saved streams.
  const playAllTracks = trendingTracks.length > 0 ? trendingTracks : savedTracks;

  // Greeting based on real user or generic
  const userName = user?.displayName || user?.email?.split('@')[0] || '';
  // A guest may be here for the first time; only an account is greeted as returning.
  const greeting = isOnline
    ? userName
      ? t('greeting.user', { name: userName })
      : t('greeting.guest')
    : t('greeting.offline');

  // Phones get the M01 / M02 composition rather than the desktop one squeezed down.
  if (layout === 'phone') {
    return (
      <PhoneHome
        isOnline={isOnline}
        userName={user ? userName.split(' ')[0] : null}
        trending={trendingTracks}
        trendingLoading={trendingLoading}
        trendingFailed={trendingFailed}
        recent={recentTracks}
        notPlayed={notPlayedTracks}
        localCount={local.tracks.length}
        saved={savedTracks}
        onPlay={handlePlay}
        retry={retryButton}
        trendingError={trendingError}
      />
    );
  }

  return (
    <motion.div
      className="@container flex flex-col gap-7 p-4 @[480px]:p-8 pb-8 overflow-auto h-full"
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
    >
      {/* Header row */}
      <motion.div
        className="flex flex-col @[480px]:flex-row @[480px]:items-center justify-between gap-4"
        variants={staggerItem}
        transition={transition.normal}
      >
        <div className="flex flex-col gap-1">
          {!isOnline && (
            <span className="inline-flex items-center gap-2 text-label-s text-goldtx font-semibold uppercase">
              <span className="w-2 h-2 rounded-full bg-gold" />
              <span>{t('offlineMode')}</span>
            </span>
          )}
          <h1 className="text-display-m text-t1 font-semibold">{greeting}</h1>
          {!isOnline && local.tracks.length > 0 && (
            <span className="text-body-m text-t2">{t('songsOnThisDevice', { count: local.tracks.length })}</span>
          )}
        </div>
        <div className="flex items-center gap-2.5">
          {!isOnline && CAPS.localLibrary && (
            <Button variant="out" to="/settings?section=connection" icon="folder">
              {t('musicFolders')}
            </Button>
          )}
          {currentTrack ? (
            <Button variant={isOnline ? 'acc' : 'gold'} icon={isPlaying ? 'pause' : 'play'} onClick={togglePlay}>
              {isPlaying ? t('pause') : t('resume')}
            </Button>
          ) : (
            playAllTracks.length > 0 && (
              <Button
                variant={isOnline ? 'acc' : 'gold'}
                icon="play"
                onClick={() => handlePlay(playAllTracks[0], playAllTracks)}
              >
                {isOnline ? t('playTrending') : t('playAll')}
              </Button>
            )
          )}
        </div>
      </motion.div>

      {/* Guest Banner */}
      {isOnline && !user && (
        <motion.div className="onstrip" variants={staggerItem} transition={transition.normal}>
          <Icon name="info" size={16} className="text-acc flex-none" />
          <span className="flex flex-col grow min-w-0 gap-px">
            <span className="text-label-l text-acc">{t('guestBanner.title')}</span>
            <span className="text-body-s text-t2">{t('guestBanner.desc')}</span>
          </span>
          <Button variant="acc" size="sm" to="/signin" state={{ mode: 'signup' }}>
            {t('guestBanner.create')}
          </Button>
          <Button variant="out" size="sm" to="/signin" state={{ mode: 'signin' }}>
            {t('common:actions.signIn')}
          </Button>
        </motion.div>
      )}

      {/* Offline banner (matching D02) */}
      {!isOnline && (
        <motion.div className="offstrip" variants={staggerItem} transition={transition.normal}>
          <Icon name="smartphone" size={16} className="text-goldtx flex-none" />
          <span className="flex flex-col grow min-w-0 gap-px">
            <span className="text-label-l text-goldtx">{t('offlineBanner.title')}</span>
            <span className="text-body-s text-t3">{t('offlineBanner.desc')}</span>
          </span>
          <Button variant="out" size="sm" icon="cloud" className="flex-none" onClick={() => setMode('online')}>
            {t('offlineBanner.goOnline')}
          </Button>
        </motion.div>
      )}

      {/* Quick Access Tiles: 2 cols on phone/web/tablet, 3 cols at desktop (@[960px]:) */}
      {(tiles.length > 0 || (isOnline && trendingLoading)) && (
        <motion.div className="flex flex-col gap-3.5" variants={staggerItem} transition={transition.normal}>
          <h2 className="text-h2 text-t1 font-semibold">{tilesTitle}</h2>
          <div className="grid gap-3 grid-cols-1 @[480px]:grid-cols-2 @[960px]:grid-cols-3">
            {isOnline && trendingLoading && tiles.length === 0 ? (
              <SkeletonTiles
                count={6}
                className="col-span-full grid grid-cols-1 @[480px]:grid-cols-2 @[960px]:grid-cols-3 gap-3"
                tileClassName="tile opacity-50 h-14 w-full"
              />
            ) : (
              tiles.map((tile) => (
                <Tile
                  key={tile.track.id}
                  title={tile.title}
                  subtitle={tile.subtitle}
                  artVariant={tile.artVariant}
                  to={tile.to}
                  thumbnail={trackArtwork(tile.track, 64)}
                  playing={isPlaying && currentTrack?.id === tile.track.id}
                  onPlay={() =>
                    currentTrack?.id === tile.track.id ? togglePlay() : handlePlay(tile.track, tileSource)
                  }
                />
              ))
            )}
          </div>
        </motion.div>
      )}

      {/* Recently played / Jump back in shelf */}
      {(recentShelf.length > 0 || recentFailed) && (
        <motion.div className="flex flex-col gap-3.5" variants={staggerItem} transition={transition.normal}>
          <div className="shead">
            <h2 className="text-h2 text-t1 font-semibold">{t('recentlyPlayed')}</h2>
            {recentShelf.length > 8 && (
              <button
                className="text-label-l text-t3 bg-transparent border-0 cursor-pointer hover:text-t1 inline-flex items-center gap-1"
                onClick={() => setAllRecent((v) => !v)}
              >
                <span>{allRecent ? t('showLess') : t('common:actions.seeAll')}</span>
                <Icon name="chevron-right" size={14} />
              </button>
            )}
          </div>
          {recentFailed ? (
            <EmptyState
              icon="wifi-off"
              title={t('couldNotLoadRecently')}
              description={loadErrorMessage(recentError)}
              action={retryButton}
            />
          ) : (
            <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2">
              {recentShelf.slice(0, allRecent ? undefined : 8).map((track, i) => (
                <Card
                  key={track.id}
                  title={track.title}
                  subtitle={track.artist}
                  artVariant={artVariantAt(i)}
                  thumbnail={trackArtwork(track, 140)}
                  to={track.albumId ? `/album/${track.albumId}` : undefined}
                  onPlay={() => handlePlay(track, recentTracks)}
                />
              ))}
            </div>
          )}
        </motion.div>
      )}

      {/* AI picks from the listening history; renders nothing until there are some */}
      {isOnline && <YouMayLike exclude={[...recentTracks, ...mostPlayed]} onPlay={handlePlay} />}

      {/* Haven't played in a while shelf - Online and signed in only */}
      {isOnline && notPlayedTracks.length > 0 && (
        <motion.div className="flex flex-col gap-3.5" variants={staggerItem} transition={transition.normal}>
          <div className="shead">
            <h2 className="text-h2 text-t1 font-semibold">{t('notPlayedInAWhile')}</h2>
          </div>
          <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2">
            {notPlayedTracks.map((track, i) => (
              <Card
                key={track.id}
                title={track.title}
                subtitle={track.artist}
                artVariant={artVariantAt(i)}
                thumbnail={trackArtwork(track, 140)}
                onPlay={() => handlePlay(track, notPlayedTracks)}
              />
            ))}
          </div>
        </motion.div>
      )}

      {/* Trending shelf (Square cards) - Online only */}
      {isOnline && (
        <motion.div className="flex flex-col gap-3.5" variants={staggerItem} transition={transition.normal}>
          <div className="shead">
            <h2 className="text-h2 text-t1 font-semibold">{t('trendingLocally')}</h2>
            {trendingShelf.length > 10 && (
              <button
                className="text-label-l text-t3 bg-transparent border-0 cursor-pointer hover:text-t1 inline-flex items-center gap-1"
                onClick={() => setAllTrending((v) => !v)}
              >
                <span>{allTrending ? t('showLess') : t('common:actions.seeAll')}</span>
                <Icon name="chevron-right" size={14} />
              </button>
            )}
          </div>
          {trendingFailed ? (
            <EmptyState
              icon="wifi-off"
              title={t('couldNotLoadTrending')}
              description={loadErrorMessage(trendingError)}
              action={retryButton}
            />
          ) : (
            <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2">
              {trendingLoading && trendingCards.length === 0 ? (
                <SkeletonTiles count={4} className="contents" />
              ) : (
                trendingCards.map((card) => (
                  <Card
                    key={card.id}
                    title={card.title}
                    subtitle={card.artist}
                    artVariant={card.artVariant}
                    to={card.to}
                    thumbnail={trackArtwork(card.track, 140)}
                    onPlay={() => handlePlay(card.track, trendingTracks)}
                  />
                ))
              )}
            </div>
          )}
        </motion.div>
      )}

      {/* Song table: most-played when signed in, otherwise just this device's songs */}
      {isOnline ? (
        user &&
        mostPlayed.length > 0 && (
          <motion.div className="flex flex-col gap-3.5" variants={staggerItem} transition={transition.normal}>
            <div className="shead">
              <h2 className="text-h2 text-t1 font-semibold">{t('mostPlayed')}</h2>
            </div>
            <div className="flex flex-col gap-0.5">
              <SongTableHeader showPlays />
              {mostPlayed.slice(0, 10).map((track, i) => (
                <SongRow
                  key={track.id}
                  track={track}
                  index={i + 1}
                  isActive={currentTrack?.id === track.id}
                  onClick={() => handlePlay(track, mostPlayed)}
                  showPlays
                />
              ))}
            </div>
          </motion.div>
        )
      ) : (
        <>
          {(trendingTracks.length > 0 || savedTracks.length === 0) && (
            <motion.div className="flex flex-col gap-3.5" variants={staggerItem} transition={transition.normal}>
              <div className="shead">
                <h2 className="text-h2 text-t1 font-semibold">{t('songsOnDevice')}</h2>
              </div>
              {trendingTracks.length === 0 ? (
                <EmptyState
                  icon="folder"
                  title={t('noMusicTitle')}
                  description={t('noMusicDesc')}
                  action={
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {CAPS.localLibrary && (
                        <Button variant="gold" to="/settings?section=connection" icon="folder">
                          {t('addMusicFolder')}
                        </Button>
                      )}
                      <Button variant="out" icon="cloud" onClick={() => setMode('online')}>
                        {t('offlineBanner.goOnline')}
                      </Button>
                    </div>
                  }
                />
              ) : (
                <div className="flex flex-col gap-0.5">
                  <SongTableHeader />
                  {trendingTracks.slice(0, 10).map((track, i) => (
                    <SongRow
                      key={track.id}
                      track={track}
                      index={i + 1}
                      isActive={currentTrack?.id === track.id}
                      onClick={() => handlePlay(track, trendingTracks)}
                    />
                  ))}
                </div>
              )}
            </motion.div>
          )}
          {savedTracks.length > 0 && (
            <motion.div className="flex flex-col gap-3.5" variants={staggerItem} transition={transition.normal}>
              <div className="flex flex-col gap-1">
                <h2 className="text-h2 text-t1 font-semibold">{t('savedWhileStreaming')}</h2>
                <span className="text-body-s text-t3">{t('savedWhileStreamingDesc')}</span>
              </div>
              <div className="flex flex-col gap-0.5">
                <SongTableHeader />
                {savedTracks.slice(0, allSaved ? undefined : 10).map((track, i) => (
                  <SongRow
                    key={track.id}
                    track={track}
                    index={i + 1}
                    isActive={currentTrack?.id === track.id}
                    onClick={() => handlePlay(track, savedTracks)}
                  />
                ))}
              </div>
              {savedTracks.length > 10 && (
                <button
                  className="self-start text-label-l text-t3 bg-transparent border-0 cursor-pointer hover:text-t1 inline-flex items-center gap-1"
                  onClick={() => setAllSaved((v) => !v)}
                >
                  <span>{allSaved ? t('showLess') : t('common:actions.seeAll')}</span>
                  <Icon name="chevron-right" size={14} />
                </button>
              )}
            </motion.div>
          )}
        </>
      )}
    </motion.div>
  );
};
export default Home;

type DayPart = 'morning' | 'afternoon' | 'evening' | 'night';

const GREETING_DAY = {
  morning: 'greetingDay.morning',
  afternoon: 'greetingDay.afternoon',
  evening: 'greetingDay.evening',
  night: 'greetingDay.night',
} as const;

/** "Thursday evening", the line above the M01 greeting: the day and part in the app language. */
const dayPart = (now = new Date()): { day: string; part: DayPart } => {
  const h = now.getHours();
  const part: DayPart = h < 5 ? 'night' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : h < 21 ? 'evening' : 'night';
  const day = new Intl.DateTimeFormat(formatLocale(), { weekday: 'long' }).format(now);
  return { day, part };
};

/** Design M01 (online) / M02 (offline) at phone width. */
const PhoneHome = ({
  isOnline,
  userName,
  trending,
  trendingLoading,
  trendingFailed,
  trendingError,
  recent,
  notPlayed,
  localCount,
  saved,
  onPlay,
  retry,
}: {
  isOnline: boolean;
  userName: string | null;
  trending: Track[];
  trendingLoading: boolean;
  trendingFailed: boolean;
  trendingError: unknown;
  recent: Track[];
  notPlayed: Track[];
  localCount: number;
  /** Offline: songs streamed here before that the stream cache still holds. */
  saved: Track[];
  onPlay: (track: Track, queue: Track[]) => void;
  retry: React.ReactNode;
}) => {
  const { t } = useTranslation(['home', 'common']);
  const { currentTrack, isPlaying, togglePlay, durationMs } = usePlayerStore();
  const position = usePlaybackPosition();
  const resume = currentTrack ?? recent[0] ?? null;
  const progress = currentTrack && durationMs ? Math.min(1, position / durationMs) : 0;
  const gold = !isOnline || resume?.source === 'local';
  const { day, part } = dayPart();
  // Continue listening already shows `resume`: the sections below start with the next song.
  const rest = resume ? recent.filter((t) => t.id !== resume.id) : recent;
  const jumpBackIn = rest.slice(0, 4);
  const shelf = rest.slice(4, 14);

  return (
    <motion.div
      className="flex flex-col gap-[22px] px-5 pt-1 pb-8 overflow-auto h-full"
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
    >
      {isOnline ? (
        <motion.div className="flex flex-col gap-0.5" variants={staggerItem} transition={transition.normal}>
          <span className="text-body-s text-t3">{t(GREETING_DAY[part], { day })}</span>
          <h1 className="text-h1 text-t1 font-semibold">
            {userName ? t('greeting.user', { name: userName }) : t('greeting.guest')}
          </h1>
        </motion.div>
      ) : (
        <motion.div className="offstrip" variants={staggerItem} transition={transition.normal}>
          <Icon name="wifi-off" size={18} className="text-goldtx flex-none" />
          <span className="flex flex-col gap-px">
            <span className="text-label-l text-goldtx">{t('offline')}</span>
            <span className="text-body-s text-t2">
              {localCount
                ? t('songsStoredOnDevice', { count: localCount })
                : saved.length > 0
                  ? t('recentStreamsCanPlay')
                  : t('noMusicStored')}
            </span>
          </span>
        </motion.div>
      )}

      {resume && (
        <motion.button
          className="surf flex items-center gap-3.5 p-3 text-left cursor-pointer"
          variants={staggerItem}
          transition={transition.normal}
          onClick={() => (currentTrack ? togglePlay() : onPlay(resume, recent))}
          aria-label={`${currentTrack && isPlaying ? t('resumeSection.pauseAria', { title: resume.title }) : t('resumeSection.playAria', { title: resume.title })}`}
        >
          <Artwork src={trackArtwork(resume, 140)} size={68} radius="sm" rings alt="" />
          <span className="flex flex-col gap-1.5 grow min-w-0">
            <span className="text-overline text-t3 uppercase">
              {isOnline ? t('resumeSection.continueListening') : t('resumeSection.resume')}
            </span>
            <span className="text-title-m text-t1 truncate">{resume.title}</span>
            <span className="flex items-center gap-2">
              <span className={cn('track', gold && 'track-gold')}>
                <i style={{ width: `${progress * 100}%` }} />
                <b style={{ left: `${progress * 100}%` }} />
              </span>
              <span className="text-mono-s font-mono text-t3 flex-none">
                {currentTrack ? formatDuration(position) : resume.artist}
              </span>
            </span>
          </span>
          <span
            className={cn(
              'inline-flex items-center justify-center w-[52px] h-[52px] rounded-[999px] border-0 cursor-pointer flex-none',
              gold
                ? 'bg-gold text-goldink [box-shadow:var(--shadow-glow-g)]'
                : 'bg-acc text-accink [box-shadow:var(--shadow-glow-s)]',
              brutal.fab,
            )}
          >
            <Icon name={currentTrack && isPlaying ? 'pause' : 'play'} size={22} />
          </span>
        </motion.button>
      )}

      {jumpBackIn.length > 0 && (
        <motion.div className="flex flex-col gap-3" variants={staggerItem} transition={transition.normal}>
          <div className="shead">
            <h2 className="text-h2 text-t1 font-semibold">{t('tilesTitle.jumpBackIn')}</h2>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {jumpBackIn.map((track) => (
              <button
                key={track.id}
                className="tile text-left cursor-pointer min-w-0"
                onClick={() => onPlay(track, recent)}
                aria-label={t('common:card.play', { title: track.title })}
              >
                <Artwork src={trackArtwork(track, 64)} size={40} radius="sm" alt="" />
                <span className="flex flex-col gap-px grow min-w-0">
                  <span className="text-label-l text-t1 truncate">{track.title}</span>
                  <span className="text-label-s text-t3 truncate">{track.artist}</span>
                </span>
              </button>
            ))}
          </div>
        </motion.div>
      )}

      {isOnline && shelf.length > 0 && (
        <motion.div className="flex flex-col gap-3" variants={staggerItem} transition={transition.normal}>
          <div className="shead">
            <h2 className="text-h2 text-t1 font-semibold">{t('recentlyPlayed')}</h2>
          </div>
          <div className="flex gap-3 overflow-x-auto no-scrollbar -mx-5 px-5">
            {shelf.map((t, i) => (
              <Card
                key={t.id}
                title={t.title}
                subtitle={t.artist}
                width={132}
                artVariant={artVariantAt(i)}
                thumbnail={trackArtwork(t, 300)}
                onPlay={() => onPlay(t, recent)}
              />
            ))}
          </div>
        </motion.div>
      )}

      {isOnline && <YouMayLike phone exclude={recent} onPlay={onPlay} />}

      {isOnline && notPlayed.length > 0 && (
        <motion.div className="flex flex-col gap-3" variants={staggerItem} transition={transition.normal}>
          <div className="shead">
            <h2 className="text-h2 text-t1 font-semibold">{t('notPlayedInAWhile')}</h2>
          </div>
          <div className="flex gap-3 overflow-x-auto no-scrollbar -mx-5 px-5">
            {notPlayed.map((t, i) => (
              <Card
                key={t.id}
                title={t.title}
                subtitle={t.artist}
                width={132}
                artVariant={artVariantAt(i)}
                thumbnail={trackArtwork(t, 300)}
                onPlay={() => onPlay(t, notPlayed)}
              />
            ))}
          </div>
        </motion.div>
      )}

      {(isOnline || localCount > 0 || trending.length > 0 || saved.length === 0) && (
        <motion.div className="flex flex-col gap-3" variants={staggerItem} transition={transition.normal}>
          <div className="shead">
            <h2 className="text-h2 text-t1 font-semibold">
              {isOnline ? t('trendingNow') : t('tilesTitle.onThisDevice')}
            </h2>
          </div>
          {trendingFailed ? (
            <EmptyState
              icon="wifi-off"
              title={t('couldNotLoadTrending')}
              description={loadErrorMessage(trendingError)}
              action={retry}
            />
          ) : trendingLoading && trending.length === 0 ? (
            <SkeletonRows count={5} rowClassName="rounded-md" />
          ) : !isOnline && localCount === 0 && trending.length === 0 ? (
            <EmptyState
              icon="download"
              title={t('noMusicTitle')}
              description={t('offlineEmpty')}
              action={
                <Button variant="acc" size="sm" to="/downloads" icon="download">
                  {t('common:nav.downloads')}
                </Button>
              }
            />
          ) : (
            <div className="flex flex-col gap-0.5 -mx-2.5">
              {trending.slice(0, isOnline ? 10 : 50).map((track, i) => (
                <SongRow
                  key={track.id}
                  track={track}
                  index={i + 1}
                  isActive={currentTrack?.id === track.id}
                  onClick={() => onPlay(track, trending)}
                />
              ))}
            </div>
          )}
        </motion.div>
      )}

      {!isOnline && saved.length > 0 && (
        <motion.div className="flex flex-col gap-3" variants={staggerItem} transition={transition.normal}>
          <div className="flex flex-col gap-0.5">
            <h2 className="text-h2 text-t1 font-semibold">{t('savedWhileStreaming')}</h2>
            <span className="text-body-s text-t3">{t('savedWhileStreamingDesc')}</span>
          </div>
          <div className="flex flex-col gap-0.5 -mx-2.5">
            {saved.slice(0, 50).map((track, i) => (
              <SongRow
                key={track.id}
                track={track}
                index={i + 1}
                isActive={currentTrack?.id === track.id}
                onClick={() => onPlay(track, saved)}
              />
            ))}
          </div>
        </motion.div>
      )}
    </motion.div>
  );
};
