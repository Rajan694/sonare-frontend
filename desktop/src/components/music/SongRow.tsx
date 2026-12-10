import React from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../lib/cn';
import { formatDuration } from '../../lib/format';
import Icon from '../ui/Icon';
import { IconButton } from '../ui/Button';
import { SourceGlyph } from '../ui/SourceGlyph';
import EqualizerBars from './EqualizerBars';
import Artwork, { trackArtwork } from './Artwork';
import type { Track } from '../../types';
import { useFavourite } from '../../api/favourites';
import { motion } from 'motion/react';
import { staggerItem, transition } from '../../lib/motion';
import { openTrackMenu } from './TrackMenu';
import { useLocalLibrary } from '../../storage/local';
import { downloadProgress, useDownload } from '../../storage/downloads';
import { usePlayerStore } from '../../store/playerContext';

interface SongRowProps {
  track: Track;
  index: number;
  /** The row is the current track; its bars move only while audio is actually playing. */
  isActive?: boolean;
  onClick?: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
  /** Shows a remove (X) button — queue and own playlists. */
  onRemove?: () => void;
  /** Add-to-playlist mode (FLOWS M08 "Add songs"): a visible + / ✓ at the row's end. */
  onAdd?: () => void;
  added?: boolean;
  hideAlbum?: boolean;
  /** The PLAYS column, for lists of the user's own songs (Library, Most played); catalog songs have no count. */
  showPlays?: boolean;
  /** Below 720px, shows "N plays" in the subtitle (Most played view). */
  showPlaysSubtitle?: boolean;
  /** Selection mode: whether this row is selected. */
  selected?: boolean;
  /** Selection mode: called when row selection is toggled (supports shift-click range). */
  onToggleSelect?: (e: React.MouseEvent) => void;
}

// The wide layout's columns, with and without PLAYS. Whole class names, so Tailwind finds them.
const WIDE_COLS = '@[720px]:grid-cols-[30px_44px_minmax(0,2.4fr)_minmax(0,1.7fr)_116px_58px_74px]';
const WIDE_COLS_PLAYS = '@[720px]:grid-cols-[30px_44px_minmax(0,2.4fr)_minmax(0,1.7fr)_116px_48px_58px_74px]';

export const SongTableHeader = ({
  children,
  className,
  showPlays,
}: {
  children?: React.ReactNode;
  className?: string;
  showPlays?: boolean;
}) => {
  const { t } = useTranslation('library');
  return (
    <div
      className={cn(
        'hidden @[480px]:grid items-center gap-4 text-label-s text-t3 pb-2.5 px-3 border-b border-ln select-none shrink-0',
        'grid-cols-[30px_44px_minmax(0,1fr)_116px_58px_74px]',
        showPlays ? WIDE_COLS_PLAYS : WIDE_COLS,
        className,
      )}
    >
      {children ? (
        children
      ) : (
        <>
          <span className="text-right">#</span>
          <span />
          <span>{t('table.title')}</span>
          <span className="hidden @[720px]:inline">{t('table.album')}</span>
          <span>{t('table.source')}</span>
          {showPlays && <span className="hidden @[720px]:inline text-right">{t('table.plays')}</span>}
          <span className="text-right flex items-center justify-end">
            <Icon name="clock" size={13} />
          </span>
          <span />
        </>
      )}
    </div>
  );
};

const SongRow = ({
  track,
  index,
  isActive,
  onClick,
  onContextMenu,
  onRemove,
  onAdd,
  added,
  hideAlbum,
  showPlays,
  showPlaysSubtitle,
  selected,
  onToggleSelect,
}: SongRowProps) => {
  const { t } = useTranslation(['library', 'common']);
  const { favourite, toggle: toggleFavourite } = useFavourite(track);
  const { isPlaying } = usePlayerStore();
  const { downloads } = useLocalLibrary();
  const download = useDownload(track.id);
  const inFlight =
    download && (download.status === 'queued' || download.status === 'downloading') ? download : undefined;
  const progress = inFlight ? (downloadProgress(inFlight) ?? 0) : undefined;
  const isLocal = track.source === 'local' || downloads.has(track.id);

  const inSelectionMode = onToggleSelect !== undefined;

  return (
    <motion.div
      className={cn(
        'group cursor-pointer select-none transition-colors duration-150 rounded-[10px] shrink-0',
        'flex items-center gap-3 p-2 min-h-[60px]',
        '@[480px]:grid @[480px]:grid-cols-[30px_44px_minmax(0,1fr)_116px_58px_74px] @[480px]:gap-4 @[480px]:px-3 @[480px]:py-[7px] @[480px]:min-h-[54px]',
        showPlays ? WIDE_COLS_PLAYS : WIDE_COLS,
        selected
          ? 'bg-s2 shadow-[inset_0_0_0_1px_var(--color-ln2)]'
          : isActive
            ? 'srow-on'
            : 'hover:bg-s1 active:bg-s2',
      )}
      variants={staggerItem}
      transition={transition.normal}
      role="row"
      aria-selected={inSelectionMode ? selected : isActive}
      onClick={(e) => {
        if (inSelectionMode) onToggleSelect(e);
        // One click or tap anywhere on the row plays it. The second click of a double-click
        // (detail 2) is ignored, so a double-click doesn't start the song twice.
        else if (e.detail <= 1) onClick?.();
      }}
      onContextMenu={onContextMenu ?? ((e) => openTrackMenu(track, e))}
    >
      {/* Index column / Checkbox: hidden on phone (< 480px) unless selection mode */}
      <span
        className={cn(
          'items-center justify-end text-mono-s text-t3',
          inSelectionMode ? 'flex' : 'hidden @[480px]:flex',
        )}
      >
        {inSelectionMode ? (
          <input
            type="checkbox"
            className="cursor-pointer accent-acc w-4 h-4 rounded border-ln"
            checked={!!selected}
            aria-label={t('library:row.select', { title: track.title })}
            onClick={(e) => {
              e.stopPropagation();
              onToggleSelect(e);
            }}
            onChange={() => {}}
          />
        ) : isActive ? (
          <EqualizerBars playing={isPlaying} />
        ) : (
          <span>{index}</span>
        )}
      </span>

      {/* Artwork: 48px on phone, 40px on >=480px */}
      <div className="flex-none">
        <Artwork
          src={trackArtwork(track)}
          alt={track.title}
          variant={`a${(index % 12 || 12) as 1}`}
          size={44}
          radius="sm"
        />
      </div>

      {/* Title & Artist */}
      <div className="flex flex-col gap-0.5 min-w-0 grow @[480px]:grow-0 pr-1">
        <div className="flex items-center gap-1.5 min-w-0">
          {/* The keyboard's way to play the row: its click (Enter, Space) reaches the row's handler. */}
          <button
            className={cn(
              'text-title-m font-medium truncate text-left bg-transparent border-0 p-0 cursor-pointer hover:underline',
              isActive ? 'text-acc' : 'text-t1',
            )}
            aria-label={t('library:row.play', { title: track.title })}
          >
            {track.title}
          </button>
          <span className="inline-flex @[480px]:hidden flex-none">
            <SourceGlyph source={isLocal ? 'local' : 'server'} />
          </span>
        </div>
        <span className="text-body-s text-t2 truncate">
          {track.artist}
          {track.album ? <span className="inline @[480px]:hidden text-t3"> · {track.album}</span> : null}
          {showPlaysSubtitle && (
            <span className="inline @[720px]:hidden text-t3">
              {' · '}
              <span>{t('common:count.plays', { count: track.playCount ?? 0 })}</span>
            </span>
          )}
        </span>
      </div>

      {/* Album column: visible only at >= 720px. YouTube songs rarely name their album, so
      the artist stands in rather than a bare dash. */}
      <div className={cn('hidden @[720px]:block text-body-m text-t2 truncate', hideAlbum && 'invisible')}>
        {track.album || track.artist}
      </div>

      {/* Source column (>= 480px): only songs on this device are marked; the rest stream. */}
      <div className="hidden @[480px]:flex items-center">
        {progress !== undefined ? (
          <span className="badge bg-local inline-flex items-center gap-1">
            <Icon name="smartphone" size={9} />
            <span>{Math.round(progress * 100)}%</span>
          </span>
        ) : isLocal ? (
          <span className="badge bg-local inline-flex items-center gap-1">
            <Icon name="smartphone" size={9} />
            <span>{t('library:source.local')}</span>
          </span>
        ) : null}
      </div>

      {/* Plays column: your own play count, >= 720px */}
      {showPlays && (
        <span
          className="hidden @[720px]:block text-mono-s text-t3 text-right"
          aria-label={t('library:row.playsAria', { count: track.playCount ?? 0 })}
        >
          {(track.playCount ?? 0).toLocaleString()}
        </span>
      )}

      {/* Duration column */}
      <span className="flex-none text-mono-s text-t3 text-right">{formatDuration(track.durationMs)}</span>

      {/* Actions: the heart is always visible, only fading in on hover where there is room */}
      <div className="flex items-center justify-end gap-0.5 flex-none">
        <IconButton
          icon="heart"
          label={favourite ? t('library:row.removeFavourite') : t('library:row.addFavourite')}
          size={28}
          active={favourite}
          className={cn(
            'inline-flex',
            !favourite &&
              'opacity-100 @[480px]:opacity-0 @[480px]:group-hover:opacity-100 hover-reveal transition-opacity',
          )}
          onClick={(e) => {
            e.stopPropagation();
            toggleFavourite();
          }}
        />
        <IconButton
          icon="more"
          label={t('library:row.more')}
          size={28}
          className="opacity-80 hover-reveal @[480px]:opacity-0 @[480px]:group-hover:opacity-100 transition-opacity"
          onClick={(e) => openTrackMenu(track, e)}
        />
        {onRemove && (
          <IconButton
            icon="close"
            label={t('library:row.remove', { title: track.title })}
            tip={t('library:row.removeTip')}
            size={28}
            className="opacity-0 hover-reveal @[480px]:opacity-0 @[480px]:group-hover:opacity-100 transition-opacity"
            onClick={(e) => {
              e.stopPropagation();
              onRemove();
            }}
          />
        )}
        {onAdd && (
          <IconButton
            icon={added ? 'check' : 'plus'}
            label={
              added
                ? t('library:row.added', { title: track.title })
                : t('library:row.addToPlaylist', { title: track.title })
            }
            tip={added ? t('library:row.addedTip') : t('library:row.addToPlaylistTip')}
            size={28}
            active={added}
            disabled={added}
            bordered
            onClick={(e) => {
              e.stopPropagation();
              onAdd();
            }}
          />
        )}
      </div>
    </motion.div>
  );
};
export default SongRow;
