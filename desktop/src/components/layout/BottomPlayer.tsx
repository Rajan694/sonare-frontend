import { Link, useLocation } from 'react-router-dom';
import { motion } from 'motion/react';
import { cn } from '../../lib/cn';
import { useTranslation } from 'react-i18next';
import { useModeStore } from '../../store/modeContext';
import { usePlayerStore } from '../../store/playerContext';
import { glass } from '../../styles/themes/glass';
import { brutal } from '../../styles/themes/brutal';
import { usePlaybackPosition } from '../../store/playbackPosition';
import { useWaveform } from '../../audio/waveform';
import { useFavourite } from '../../api/favourites';
import Icon from '../ui/Icon';
import { IconButton } from '../ui/Button';
import { Slider } from '../ui/Slider';
import { SourceGlyph } from '../ui/SourceGlyph';
import Artwork, { trackArtwork } from '../music/Artwork';
import Waveform from '../music/Waveform';
import TrackDownloadButton from '../music/TrackDownloadButton';
import LyricsButton from '../music/LyricsButton';
import SeekButton from '../music/SeekButton';
import { formatDuration } from '../../lib/format';
import * as player from '../../audio/player';
import { useAppDispatch, useAppSelector } from '../../store';
import { toggleQueue } from '../../store/uiSlice';
import { playsFrom, useLocalLibrary } from '../../storage/local';
import { addToPlaylistDialog } from '../../store/dialogs';
import { requireAccount } from '../../api/accountGate';
import i18n from '../../i18n';
import type { Track } from '../../types';

/** Playlists live in the account: a guest signs in first, then the picker opens. */
export const addCurrentToPlaylist = (track: Track): void => {
  requireAccount(i18n.t('library:account.createPlaylists'), () => addToPlaylistDialog([track]));
};

const BottomPlayer = () => {
  const dispatch = useAppDispatch();
  const queueOpen = useAppSelector((s) => s.ui.queueOpen);
  const { pathname } = useLocation();
  const { mode } = useModeStore();
  const { t } = useTranslation('player');
  const {
    state,
    currentTrack,
    isPlaying,
    isLoading,
    durationMs,
    playbackError,
    togglePlay,
    seekRatio,
    next,
    previous,
    volume,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
  } = usePlayerStore();
  const positionMs = usePlaybackPosition();
  const isOffline = mode === 'offline';
  const local = useLocalLibrary();

  const { peaks, real: realPeaks } = useWaveform(currentTrack);
  const { favourite, toggle: toggleFavourite } = useFavourite(currentTrack);

  // Nothing to control until a track is picked: the bar only takes space while it's useful.
  if (!currentTrack) return null;

  // Prefer the decoded duration from the audio element; fall back to the catalog value
  // before the stream has loaded its metadata.
  const effectiveDurationMs = durationMs || currentTrack.durationMs || 1;
  const positionRatio = positionMs / effectiveDurationMs;

  return (
    // Three columns: the side ones split whatever the transport leaves, so the transport
    // stays centred and the utilities sit against the right edge at any width.
    <footer
      // border-*-1, not border-*: Brutal's 2px .border-r/.border-b/.border-t rule must miss the bars (1px).
      className={cn(
        'flex h-[88px] flex-none items-center gap-5 border-t-1 border-t-ln2 bg-s1 px-5 [box-shadow:var(--shadow-eplayer)] min-w-0 overflow-hidden',
        glass.bar,
        brutal.player,
      )}
    >
      <div className="flex items-center gap-2 sm:gap-3 flex-1 basis-0 min-w-[240px]">
        <Link
          to="/now-playing"
          className="flex items-center gap-3 min-w-0 no-underline text-inherit"
          aria-label={t('bottomPlayer.openNowPlaying')}
        >
          <motion.div layoutId="now-playing-artwork" className="flex-none">
            <Artwork
              src={trackArtwork(currentTrack, 64)}
              alt={currentTrack.title}
              variant="a1"
              size={48}
              radius="sm"
              rings
            />
          </motion.div>
          <span className="flex flex-col grow gap-0.5 min-w-0">
            <span className="flex items-center gap-1.5 min-w-0">
              <span className="text-label-l sm:text-title-m text-t1 truncate">{currentTrack.title}</span>
              <SourceGlyph source={playsFrom(currentTrack, local)} />
            </span>
            {playbackError ? (
              <span className="text-label-s text-red truncate" role="alert">
                {playbackError}
              </span>
            ) : (
              <span className="text-label-s sm:text-body-s text-t2 truncate">{currentTrack.artist}</span>
            )}
          </span>
        </Link>
        <span className="flex items-center gap-0.5 flex-none">
          {playbackError && (
            <IconButton
              icon="sync"
              label={t('bottomPlayer.retryPlayback')}
              size={32}
              onClick={() => player.retry().catch(() => {})}
            />
          )}
          <IconButton
            icon="heart"
            label={favourite ? t('bottomPlayer.removeFromFavourites') : t('bottomPlayer.addToFavourites')}
            size={32}
            active={favourite}
            onClick={toggleFavourite}
            className="hidden min-[900px]:inline-flex"
          />
          {/* Under 1280 px these wait in Now Playing (the heart under 900 px), so the song's title
              keeps room to be read: at 1100 px it was down to about 68 px. */}
          <IconButton
            icon="playlist-add"
            label={t('bottomPlayer.addToPlaylist')}
            size={32}
            onClick={() => addCurrentToPlaylist(currentTrack)}
            className="hidden min-[1280px]:inline-flex"
          />
          <TrackDownloadButton track={currentTrack} size={32} className="hidden min-[1280px]:inline-flex" />
        </span>
      </div>

      <div className="flex flex-col gap-1 flex-[0_1_600px] min-w-[240px]">
        <div className="flex items-center justify-center gap-2 sm:gap-3.5">
          <IconButton
            icon="shuffle"
            label={state.shuffle ? t('bottomPlayer.shuffleOn') : t('bottomPlayer.shuffleOff')}
            size={28}
            active={state.shuffle}
            onClick={toggleShuffle}
          />
          <IconButton icon="skip-back" label={t('bottomPlayer.previousTrack')} kbd="←←" size={32} onClick={previous} />
          <SeekButton direction="back" size={32} />
          <button
            className={cn(
              'playbtn playbtn-40 flex-none',
              isOffline ? 'bg-gold text-goldink shadow-glow-g' : 'bg-acc shadow-glow-s',
            )}
            aria-label={isPlaying ? t('bottomPlayer.pause') : t('bottomPlayer.play')}
            data-tip={isPlaying ? t('bottomPlayer.pause') : t('bottomPlayer.play')}
            data-tip-kbd="Space"
            onClick={togglePlay}
            disabled={isLoading}
          >
            <Icon
              name={isLoading ? 'loader' : isPlaying ? 'pause' : 'play'}
              size={18}
              className={cn(isLoading && 'animate-spin')}
            />
          </button>
          <SeekButton direction="forward" size={32} />
          <IconButton icon="skip-forward" label={t('bottomPlayer.nextTrack')} kbd="→→" size={32} onClick={next} />
          <IconButton
            icon={state.repeat === 'one' ? 'repeat-one' : 'repeat'}
            label={
              state.repeat === 'one'
                ? t('bottomPlayer.repeatOne')
                : state.repeat === 'all'
                  ? t('bottomPlayer.repeatAll')
                  : t('bottomPlayer.repeatOff')
            }
            size={28}
            active={state.repeat !== 'off'}
            onClick={cycleRepeat}
          />
        </div>

        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
          <span className="text-mono-s text-t2 flex-none">{formatDuration(positionMs)}</span>
          <div className="grow min-w-0 overflow-hidden flex items-center">
            <Waveform
              peaks={peaks}
              real={realPeaks}
              barCount={80}
              positionRatio={positionRatio}
              durationMs={effectiveDurationMs}
              offline={isOffline}
              className="h-[20px]"
              onSeek={seekRatio}
            />
          </div>
          <span className="text-mono-s text-t3 flex-none">{formatDuration(effectiveDurationMs)}</span>
        </div>
      </div>

      <div className="flex items-center gap-0.5 sm:gap-1 flex-1 basis-0 min-w-max justify-end">
        <LyricsButton
          track={currentTrack}
          className={cn('ib ib-32 hidden min-[900px]:inline-flex', pathname === '/lyrics' && 'text-acc bg-accbg')}
          iconSize={16}
        />
        <button
          className={cn('ib ib-32', queueOpen && 'text-acc bg-accbg')}
          aria-label={t('bottomPlayer.queue')}
          data-tip={t('bottomPlayer.queue')}
          data-tip-kbd="Ctrl Q"
          onClick={() => dispatch(toggleQueue())}
        >
          <Icon name="list" size={16} />
        </button>
        <Link
          to="/equalizer"
          className={cn('ib ib-32 hidden min-[900px]:inline-flex', pathname === '/equalizer' && 'text-acc bg-accbg')}
          aria-label={t('bottomPlayer.equalizer')}
          data-tip={t('bottomPlayer.equalizer')}
        >
          <Icon name="sliders" size={16} />
        </Link>
        <div className="hidden lg:flex items-center gap-1.5 flex-none w-24 xl:w-28">
          <button
            className={cn('ib ib-28 flex-none', volume === 0 ? 'text-t4' : 'text-t3')}
            aria-label={volume === 0 ? t('bottomPlayer.unmute') : t('bottomPlayer.mute')}
            data-tip={volume === 0 ? t('bottomPlayer.unmute') : t('bottomPlayer.mute')}
            onClick={toggleMute}
          >
            <Icon name={volume === 0 ? 'mute' : 'volume'} size={14} />
          </button>
          <Slider
            value={volume * 100}
            variant={isOffline ? 'gold' : 'acc'}
            ariaLabel={t('bottomPlayer.volume')}
            valueText={`${Math.round(volume * 100)}%`}
            onChange={(v) => setVolume(v / 100)}
            className="w-full"
          />
        </div>
        <Link
          to="/now-playing"
          className="ib ib-32"
          aria-label={t('bottomPlayer.fullScreenPlayer')}
          data-tip={t('bottomPlayer.fullScreenPlayer')}
        >
          <Icon name="maximize" size={16} />
        </Link>
      </div>
    </footer>
  );
};
export default BottomPlayer;
