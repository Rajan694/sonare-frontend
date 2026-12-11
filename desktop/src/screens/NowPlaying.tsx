import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { useModeStore } from '../store/modeContext';
import { useNetworkUp } from '../lib/network';
import { usePlayerStore } from '../store/playerContext';
import { usePlaybackPosition } from '../store/playbackPosition';
import { useWaveform } from '../audio/waveform';
import { useFavourite } from '../api/favourites';
import Artwork, { trackArtwork } from '../components/music/Artwork';
import { useArtColor } from '../lib/useArtColor';
import Waveform from '../components/music/Waveform';
import TrackDownloadButton from '../components/music/TrackDownloadButton';
import LyricsButton from '../components/music/LyricsButton';
import SeekButton from '../components/music/SeekButton';
import { addCurrentToPlaylist } from '../components/layout/BottomPlayer';
import Button, { IconButton } from '../components/ui/Button';
import Icon from '../components/ui/Icon';
import { SourceGlyph } from '../components/ui/SourceGlyph';
import { Slider } from '../components/ui/Slider';
import { EmptyState } from '../components/ui/EmptyState';
import { formatDuration } from '../lib/format';
import { playingFromName } from '../i18n';
import { cn } from '../lib/cn';
import * as player from '../audio/player';
import { isAvailableOffline, playsFrom, useLocalLibrary } from '../storage/local';
import { useSavedStreams } from '../storage/savedStreams';

export const UP_NEXT_COUNT = 10;

const NowPlaying = () => {
  const navigate = useNavigate();
  const { t } = useTranslation(['player', 'common']);
  const kindLabel = (kind: string): string => {
    switch (kind) {
      case 'Album':
        return t('player:nowPlaying.playingFromKinds.album');
      case 'Playlist':
        return t('player:nowPlaying.playingFromKinds.playlist');
      case 'Artist':
        return t('player:nowPlaying.playingFromKinds.artist');
      case 'Search':
        return t('player:nowPlaying.playingFromKinds.search');
      case 'Library':
        return t('player:nowPlaying.playingFromKinds.library');
      default:
        return kind;
    }
  };
  // Leave full screen: back where the user came from, or Home on a direct visit.
  const exit = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/home'));
  const { mode } = useModeStore();
  const {
    state,
    currentTrack,
    isPlaying,
    isLoading,
    playbackError,
    durationMs: liveDurationMs,
    togglePlay,
    seekRatio,
    next,
    previous,
    volume,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
    playTrack,
  } = usePlayerStore();
  const positionMs = usePlaybackPosition();
  const isOffline = mode === 'offline';
  const networkUp = useNetworkUp();
  const local = useLocalLibrary();
  const savedStreams = useSavedStreams();

  const { peaks, real: realPeaks } = useWaveform(currentTrack);
  const { favourite, toggle: toggleFavourite } = useFavourite(currentTrack);
  const artColor = useArtColor(currentTrack ? trackArtwork(currentTrack, 640) : null);

  if (!currentTrack) {
    return (
      <div className="@container flex items-center justify-center h-full p-8">
        <EmptyState
          icon="music"
          title={t('player:nowPlaying.nothingPlaying.title')}
          description={t('player:nowPlaying.nothingPlaying.description')}
          action={
            <Button variant="acc" to="/home">
              {t('player:nowPlaying.nothingPlaying.goHome')}
            </Button>
          }
        />
      </div>
    );
  }

  const durationMs = liveDurationMs || currentTrack.durationMs || 1;
  const positionRatio = positionMs / durationMs;
  const remainingMs = Math.max(0, durationMs - positionMs);

  // Next upcoming tracks from queue (up to UP_NEXT_COUNT, skipping tracks without local copy when offline)
  const currentIndex = state.index >= 0 ? state.index : 0;
  const upcomingQueue = state.queue
    .slice(currentIndex + 1)
    .filter((t) => !isOffline || isAvailableOffline(t.id))
    .slice(0, UP_NEXT_COUNT);

  // Where the queue came from (an album, a playlist, a search …); else the song's album.
  const from = state.playingFrom ?? (currentTrack.album ? { kind: 'Album', name: currentTrack.album } : null);
  const sourceEyebrow = from ? (
    <span className="flex flex-col items-center justify-center gap-0.5 min-w-0">
      <span className="text-overline text-t3 uppercase tracking-wider">
        {t('player:nowPlaying.playingFrom', { kind: kindLabel(from.kind) })}
      </span>
      <span className="text-label-m text-t1 truncate max-w-[200px] @sm:max-w-[320px] font-medium">
        {playingFromName(from)}
      </span>
    </span>
  ) : null;

  // A finished download plays from disk too.
  const onDevice = playsFrom(currentTrack, local) === 'local';
  // Offline, a streamed song can only be playing because the stream cache holds it whole.
  const savedStream = isOffline && !onDevice && savedStreams.some((track) => track.id === currentTrack.id);
  const fromPhone = onDevice || savedStream;

  // Codec/bitrate/origin metadata
  const metaParts: string[] = [];
  if (currentTrack.codec) metaParts.push(currentTrack.codec);
  if (currentTrack.bitrateKbps) metaParts.push(`${currentTrack.bitrateKbps} kbps`);
  if (currentTrack.source === 'local') {
    if (currentTrack.localPath) {
      const parts = currentTrack.localPath.split('/');
      parts.pop(); // filename
      const folder = parts.slice(-2).join('/');
      if (folder) metaParts.push(`/${folder}`);
    }
  }

  // The two main glows take the cover's colour when it has one; the fixed colours otherwise.
  const glow = artColor
    ? { backgroundColor: artColor, transition: 'background-color 600ms ease' }
    : { transition: 'background-color 600ms ease' };

  return (
    <div className="@container relative w-full h-full min-h-full overflow-hidden bg-bg text-t1 flex flex-col justify-between select-none">
      {/* Ambient glowing background */}
      <div className="sticky top-0 h-0 flex-none" aria-hidden>
        <div className="ambient h-dvh pointer-events-none">
          <i
            className={cn(
              isOffline ? 'bg-gold' : 'bg-blob-blue',
              'w-[400px] h-[400px] @3xl:w-[700px] @3xl:h-[700px] -top-[120px] @3xl:-top-[200px] -left-[100px] @3xl:-left-[180px]',
            )}
            style={{ opacity: isOffline ? 0.18 : 0.45, ...glow }}
          />
          <i
            className={cn(
              isOffline ? 'bg-blob-amber' : 'bg-blob-green',
              'w-[350px] h-[350px] @3xl:w-[560px] @3xl:h-[560px] top-[100px] @3xl:top-[140px] -right-[100px] @3xl:-right-[140px]',
            )}
            style={{ opacity: isOffline ? 0.2 : 0.4, ...glow }}
          />
          <i
            className="bg-blob-purple w-[300px] h-[300px] @3xl:w-[460px] @3xl:h-[460px] bottom-[10px] @3xl:top-[440px] left-[50px] @3xl:left-[480px]"
            style={{ opacity: 0.25 }}
          />
        </div>
      </div>

      {/* Top bar */}
      <header className="relative z-10 flex items-center justify-between flex-none h-14 @3xl:h-16 landscape-short:h-12 px-4 @3xl:px-7">
        <button
          onClick={exit}
          className="flex items-center gap-2 min-h-11 min-w-11 -ml-2 px-2 text-t2 hover:text-t1 transition-colors text-label-m cursor-pointer group"
          aria-label={t('player:nowPlaying.back')}
        >
          <Icon name="chevron-down" size={18} className="rotate-90 group-hover:-translate-x-0.5 transition-transform" />
          <span className="hidden @sm:inline">{t('player:nowPlaying.back')}</span>
        </button>

        {sourceEyebrow}

        <div className="flex items-center gap-2 flex-none">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 h-6.5 px-2.5 rounded-full text-label-s font-semibold',
              isOffline || !networkUp ? 'bg-goldbg text-goldtx' : 'bg-accbg text-acc',
            )}
          >
            <Icon name={isOffline ? 'smartphone' : networkUp ? 'cloud' : 'wifi-off'} size={12} />
            <span className="tracking-wide">
              {isOffline
                ? t('player:nowPlaying.status.offline')
                : networkUp
                  ? t('player:nowPlaying.status.online')
                  : t('player:nowPlaying.status.noInternet')}
            </span>
          </span>
          <button
            onClick={exit}
            className="ib ib-32 text-t2 hover:text-t1 hover:bg-s3 rounded-full flex items-center justify-center transition-colors"
            aria-label={t('player:nowPlaying.exitFullScreen')}
            data-tip={t('player:nowPlaying.exitFullScreen')}
            data-tip-kbd="Esc"
          >
            <Icon name="minimize" size={16} />
          </button>
        </div>
      </header>

      {/* Main content. Artwork beside the details from 1024 px wide, and on phones held sideways;
          stacked otherwise (a 768 px portrait tablet left the details only ~200 px). Whatever
          doesn't fit scrolls here, so nothing spills over the header. */}
      <div className="relative z-10 flex-1 min-h-0 flex flex-col overflow-y-auto">
        <div className="my-auto shrink-0 lg:flex-1 lg:min-h-0 lg:my-0 landscape-short:flex-1 landscape-short:min-h-0 landscape-short:my-0 flex flex-col lg:flex-row lg:items-center landscape-short:flex-row landscape-short:items-center justify-center px-6 @3xl:px-14 py-4 @3xl:py-6 landscape-short:py-3 gap-8 @3xl:gap-14 max-w-[1280px] mx-auto w-full">
          {/* Artwork Column */}
          <div className="flex flex-col items-center justify-center flex-none w-full lg:w-auto landscape-short:w-auto">
            <motion.div layoutId="now-playing-artwork" className="relative flex items-center justify-center">
              <Artwork
                src={trackArtwork(currentTrack, 640)}
                resolution={640}
                alt={currentTrack.title}
                variant="a1"
                radius="xl"
                rings
                className={cn(
                  'w-[280px] h-[280px] @sm:w-[320px] @sm:h-[320px] @xl:w-[380px] @xl:h-[380px] @3xl:w-[400px] @3xl:h-[400px] @5xl:w-[440px] @5xl:h-[440px]',
                  // Never taller than the space under the header (phones held sideways, short windows).
                  'max-w-[calc(100dvh-8rem)] max-h-[calc(100dvh-8rem)]',
                  'shadow-e4 transition-all duration-300',
                )}
              />
            </motion.div>
          </div>

          {/* Right Info/Controls/Queue Column */}
          <div className="flex flex-col gap-5 min-w-0 min-h-0 flex-1 w-full max-w-[620px] mx-auto lg:mx-0 lg:max-h-full lg:overflow-y-auto landscape-short:mx-0 landscape-short:max-h-full landscape-short:overflow-y-auto landscape-short:gap-3">
            {/* Track Details */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-col min-w-0">
                  <h1 className="text-h1 @sm:text-display-m @3xl:text-display landscape-short:text-h1 text-t1 font-bold tracking-tight truncate">
                    {currentTrack.title}
                  </h1>
                  {currentTrack.artistId ? (
                    <Link
                      to={`/artist/${currentTrack.artistId}`}
                      className="text-title-l @3xl:text-h2 text-t2 hover:text-t1 transition-colors truncate w-fit"
                    >
                      {currentTrack.artist}
                    </Link>
                  ) : (
                    <span className="text-title-l @3xl:text-h2 text-t2 truncate">{currentTrack.artist}</span>
                  )}
                </div>
              </div>

              {/* Error state if any */}
              {playbackError && (
                <div className="flex items-center gap-2 mt-1" role="alert">
                  <span className="text-body-m text-red">{playbackError}</span>
                  <Button variant="out" size="sm" onClick={() => player.retry().catch(() => {})}>
                    {t('common:actions.retry')}
                  </Button>
                </div>
              )}

              {/* Badges & Codec */}
              <div className="flex items-center gap-2.5 mt-1 flex-wrap">
                <span
                  className={cn(
                    'inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full text-label-s font-semibold flex-none',
                    fromPhone ? 'bg-goldbg text-goldtx' : 'bg-accbg text-acc',
                  )}
                >
                  <Icon name={fromPhone ? 'smartphone' : 'cloud'} size={12} />
                  <span>
                    {onDevice
                      ? t('player:nowPlaying.onThisDevice')
                      : savedStream
                        ? t('player:nowPlaying.savedWhileStreaming')
                        : t('player:nowPlaying.needsInternet')}
                  </span>
                </span>
                {metaParts.length > 0 && <span className="text-mono-s text-t3 truncate">{metaParts.join(' · ')}</span>}
              </div>
            </div>

            {/* Waveform seek rail */}
            <div className="flex flex-col gap-2 w-full">
              <Waveform
                peaks={peaks}
                real={realPeaks}
                barCount={150}
                positionRatio={positionRatio}
                durationMs={durationMs}
                offline={isOffline}
                onSeek={seekRatio}
                className="h-9 @3xl:h-10"
              />
              <div className="flex items-center justify-between text-mono-s @3xl:text-mono-m">
                <span className="text-t2">{formatDuration(positionMs)}</span>
                <span className="text-t3">-{formatDuration(remainingMs)}</span>
              </div>
            </div>

            {/* Controls. Measured against their own width (the column is narrow beside the artwork). */}
            <div className="@container flex flex-col gap-3 w-full">
              {/* Transport: one row that never wraps, Play in the middle with the same buttons on
              either side. The 10-second jumps join only when all seven fit. */}
              <div
                className="flex items-center justify-between @[432px]:justify-center @[432px]:gap-5 flex-nowrap"
                data-testid="np-transport"
              >
                <IconButton
                  icon="shuffle"
                  label={state.shuffle ? t('player:nowPlaying.shuffleOn') : t('player:nowPlaying.shuffleOff')}
                  size={40}
                  active={state.shuffle}
                  onClick={toggleShuffle}
                  className={state.shuffle ? (isOffline ? 'text-goldtx' : 'text-acc') : 'text-t2'}
                />
                <IconButton
                  icon="skip-back"
                  label={t('player:nowPlaying.previousTrack')}
                  kbd="←←"
                  size={44}
                  onClick={previous}
                  className="text-t1"
                />
                <span className="hidden @[330px]:contents">
                  <SeekButton direction="back" size={40} className="text-t1" />
                </span>
                <button
                  className={cn(
                    'playbtn playbtn-56 flex-none transition-transform active:scale-95',
                    isOffline ? 'bg-gold text-goldink shadow-glow-g' : 'bg-acc text-accink shadow-glow-s',
                  )}
                  aria-label={isPlaying ? t('player:nowPlaying.pause') : t('player:nowPlaying.play')}
                  data-tip={isPlaying ? t('player:nowPlaying.pause') : t('player:nowPlaying.play')}
                  data-tip-kbd="Space"
                  onClick={togglePlay}
                  disabled={isLoading}
                >
                  <Icon
                    name={isLoading ? 'loader' : isPlaying ? 'pause' : 'play'}
                    size={26}
                    className={cn(isLoading && 'animate-spin')}
                  />
                </button>
                <span className="hidden @[330px]:contents">
                  <SeekButton direction="forward" size={40} className="text-t1" />
                </span>
                <IconButton
                  icon="skip-forward"
                  label={t('player:nowPlaying.nextTrack')}
                  kbd="→→"
                  size={44}
                  onClick={next}
                  className="text-t1"
                />
                <IconButton
                  icon={state.repeat === 'one' ? 'repeat-one' : 'repeat'}
                  label={
                    state.repeat === 'one'
                      ? t('player:nowPlaying.repeatOne')
                      : state.repeat === 'all'
                        ? t('player:nowPlaying.repeatAll')
                        : t('player:nowPlaying.repeatOff')
                  }
                  size={40}
                  active={state.repeat !== 'off'}
                  onClick={cycleRepeat}
                  className={state.repeat !== 'off' ? (isOffline ? 'text-goldtx' : 'text-acc') : 'text-t2'}
                />
              </div>

              {/* This song's actions, and the volume where there is room */}
              <div className="flex items-center justify-center @[400px]:justify-between gap-2" data-testid="np-actions">
                <div className="flex items-center gap-1 @[330px]:gap-2">
                  <IconButton
                    icon="heart"
                    label={
                      favourite ? t('player:nowPlaying.removeFromFavourites') : t('player:nowPlaying.addToFavourites')
                    }
                    size={40}
                    active={favourite}
                    onClick={toggleFavourite}
                    className={favourite ? (isOffline ? 'text-goldtx' : 'text-acc') : 'text-t2'}
                  />
                  <IconButton
                    icon="playlist-add"
                    label={t('player:nowPlaying.addToPlaylist')}
                    size={40}
                    onClick={() => addCurrentToPlaylist(currentTrack)}
                    className="text-t2"
                  />
                  <TrackDownloadButton track={currentTrack} size={40} className="text-t2" />
                  <LyricsButton
                    track={currentTrack}
                    className="ib ib-40 flex items-center justify-center text-t2 hover:text-t1 hover:bg-s3 rounded-full transition-colors"
                    iconSize={20}
                  />
                  <Link
                    to="/equalizer"
                    className="ib ib-40 flex items-center justify-center text-t2 hover:text-t1 hover:bg-s3 rounded-full transition-colors"
                    aria-label={t('player:nowPlaying.equalizer')}
                    data-tip={t('player:nowPlaying.equalizer')}
                  >
                    <Icon name="sliders" size={20} />
                  </Link>
                </div>

                {/* Volume (padded on the right so the slider thumb at 100% stays inside the column) */}
                <div className="hidden @[400px]:flex items-center gap-2 flex-none w-[130px] pr-1.5">
                  <button
                    className="ib ib-28 flex-none text-t2 hover:text-t1"
                    aria-label={volume === 0 ? t('player:nowPlaying.unmute') : t('player:nowPlaying.mute')}
                    data-tip={volume === 0 ? t('player:nowPlaying.unmute') : t('player:nowPlaying.mute')}
                    onClick={toggleMute}
                  >
                    <Icon name={volume === 0 ? 'mute' : 'volume'} size={16} />
                  </button>
                  <Slider
                    value={volume * 100}
                    variant={isOffline ? 'gold' : 'acc'}
                    ariaLabel={t('player:nowPlaying.volume')}
                    onChange={(v) => setVolume(v / 100)}
                    className="w-full"
                  />
                </div>
              </div>
            </div>

            {/* UP NEXT. Left out on phones held sideways: there is no room beside the artwork. */}
            {upcomingQueue.length > 0 && (
              <div className="flex flex-col gap-2.5 mt-2 pt-2 border-t border-ln/60 min-h-0 landscape-short:hidden">
                <div className="flex items-center justify-between">
                  <span className="text-overline text-t3 uppercase font-semibold tracking-wider">
                    {t('player:nowPlaying.upNext')}
                  </span>
                  <Link
                    to="/queue"
                    className="inline-flex items-center min-h-11 -my-3 pl-2 text-label-s text-t2 hover:text-t1 transition-colors"
                  >
                    {t('player:nowPlaying.openQueue')}
                  </Link>
                </div>

                <div className="flex flex-col gap-1 min-h-0 overflow-y-auto pr-1">
                  {upcomingQueue.map((track, i) => (
                    <button
                      key={track.id || i}
                      type="button"
                      aria-label={t('player:nowPlaying.playTrackBy', { title: track.title, artist: track.artist })}
                      onClick={() => playTrack(track)}
                      className="flex items-center gap-3 p-1.5 rounded-lg hover:bg-s2/80 transition-colors cursor-pointer group w-full text-left bg-transparent border-0 font-inherit text-inherit"
                    >
                      <Artwork src={trackArtwork(track, 64)} alt={track.title} variant="a1" size={34} radius="sm" />
                      <span className="flex flex-col min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 min-w-0">
                          <span className="text-label-m text-t1 truncate group-hover:text-acc transition-colors font-medium">
                            {track.title}
                          </span>
                          <SourceGlyph source={playsFrom(track, local)} />
                        </span>
                        <span className="text-label-s text-t3 truncate">{track.artist}</span>
                      </span>
                      {track.durationMs && (
                        <span className="text-mono-s text-t3 flex-none pr-1">{formatDuration(track.durationMs)}</span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="h-4 flex-none" />
    </div>
  );
};
export default NowPlaying;
