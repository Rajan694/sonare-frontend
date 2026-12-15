import React from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { cn } from '../../lib/cn';
import { useTranslation } from 'react-i18next';
import { useModeStore } from '../../store/modeContext';
import { usePlayerStore } from '../../store/playerContext';
import { glass } from '../../styles/themes/glass';
import { brutal } from '../../styles/themes/brutal';
import { usePlaybackPosition } from '../../store/playbackPosition';
import { useFavourite } from '../../api/favourites';
import Icon from '../ui/Icon';
import { IconButton } from '../ui/Button';
import { SourceGlyph } from '../ui/SourceGlyph';
import Artwork, { trackArtwork } from '../music/Artwork';
import { playsFrom, useLocalLibrary } from '../../storage/local';
import * as player from '../../audio/player';

const MiniPlayer = () => {
  const { t } = useTranslation('player');
  const { mode } = useModeStore();
  const { currentTrack, isPlaying, isLoading, playbackError, durationMs, togglePlay, next } = usePlayerStore();
  const positionMs = usePlaybackPosition();

  const isOffline = mode === 'offline';
  const local = useLocalLibrary();
  const { favourite, toggle: toggleFavourite } = useFavourite(currentTrack);

  if (!currentTrack) return null;

  const effectiveDurationMs = durationMs || currentTrack.durationMs || 1;
  const progressPercent = Math.min(100, Math.max(0, (positionMs / effectiveDurationMs) * 100));

  return (
    <div
      className={cn(
        'flex items-center gap-3 h-16 px-[10px] bg-s2 border-t border-ln2 flex-none relative no-underline text-inherit before:absolute before:left-0 before:right-0 before:top-[-1px] before:block before:h-[2px] before:bg-[linear-gradient(90deg,var(--color-acc)_0%,var(--color-acc)_38%,var(--color-ln2)_38%,var(--color-ln2)_100%)]',
        glass.bar,
        glass.mini,
        brutal.player,
      )}
    >
      {/* 2px progress line along top edge */}
      <div className="absolute top-[-1px] left-0 right-0 h-[2px] bg-ln2 overflow-hidden pointer-events-none">
        <div
          className={cn('h-full transition-all duration-200', isOffline ? 'bg-gold' : 'bg-acc')}
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {/* A real link, like the desktop player's: focusable, and Enter opens now-playing. */}
      <Link
        to="/now-playing"
        className="flex items-center gap-3 grow min-w-0 no-underline text-inherit"
        aria-label={t('bottomPlayer.openNowPlaying')}
      >
        <motion.div layoutId="now-playing-artwork" className="flex-none">
          <Artwork
            src={trackArtwork(currentTrack, 64)}
            alt={currentTrack.title}
            variant="a1"
            size={44}
            radius="sm"
            rings
          />
        </motion.div>
        <span className="flex flex-col grow gap-0.5 min-w-0">
          <span className="flex items-center gap-1.5 min-w-0">
            <span className="text-title-m text-t1 truncate">{currentTrack.title}</span>
            <SourceGlyph source={playsFrom(currentTrack, local)} />
          </span>
          {playbackError ? (
            <span className="text-body-s text-red truncate" role="alert">
              {playbackError}
            </span>
          ) : (
            <span className="text-body-s text-t2 truncate">{currentTrack.artist}</span>
          )}
        </span>
      </Link>

      <div className="flex items-center gap-0.5 flex-none">
        {playbackError ? (
          <IconButton
            icon="sync"
            label={t('bottomPlayer.retryPlayback')}
            size={32}
            onClick={() => player.retry().catch(() => {})}
          />
        ) : (
          <IconButton
            icon="heart"
            label={favourite ? t('bottomPlayer.removeFromFavourites') : t('bottomPlayer.addToFavourites')}
            size={32}
            active={favourite}
            onClick={toggleFavourite}
          />
        )}
        <button
          className={cn('ib flex-none text-t1')}
          aria-label={
            isLoading ? t('miniPlayer.loading') : isPlaying ? t('bottomPlayer.pause') : t('bottomPlayer.play')
          }
          onClick={togglePlay}
          disabled={isLoading}
        >
          <Icon
            name={isLoading ? 'loader' : isPlaying ? 'pause' : 'play'}
            size={20}
            className={cn(isLoading && 'animate-spin')}
          />
        </button>
        <IconButton icon="skip-forward" label={t('bottomPlayer.nextTrack')} size={32} onClick={next} />
      </div>
    </div>
  );
};
export default MiniPlayer;
