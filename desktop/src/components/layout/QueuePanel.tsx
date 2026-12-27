import React, { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useModeStore } from '../../store/modeContext';
import { usePlayerStore } from '../../store/playerContext';
import { usePlaybackPosition } from '../../store/playbackPosition';
import { useAppDispatch, useAppSelector } from '../../store';
import { closeRecentQueues, openRecentQueues } from '../../store/uiSlice';
import { requireAccount } from '../../api/accountGate';
import { nextQueuePlaylistName } from '../../../../shared/player/playlistNames';
import { listMs } from '../../../../shared/player/queueTime';
import { useAuth } from '../../api/hooks';
import { saveQueueAsPlaylist } from '../../api/newPlaylist';
import { canPlayHere } from '../../app/queueSteps';
import { isAvailableOffline, playsFrom, useLocalLibrary } from '../../storage/local';
import Button, { IconButton } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import Icon from '../ui/Icon';
import { SourceGlyph } from '../ui/SourceGlyph';
import Artwork, { trackArtwork } from '../music/Artwork';
import RecentQueues from './RecentQueues';
import { cn } from '../../lib/cn';
import { formatDuration, roughDuration } from '../../lib/format';
import { glass } from '../../styles/themes/glass';
import { useVirtualRows } from '../../lib/useVirtualRows';

export const PLAYED_COUNT = 2;

interface QueuePanelProps {
  onClose: () => void;
  isMobileSheet?: boolean;
}

const QueuePanel = ({ onClose, isMobileSheet = false }: QueuePanelProps) => {
  const navigate = useNavigate();
  const { mode } = useModeStore();
  const { t } = useTranslation('player');
  const {
    state,
    playAt,
    currentTrack,
    durationMs,
    isPlaying,
    isLoading,
    togglePlay,
    toggleShuffle,
    cycleRepeat,
    removeFromQueue,
    moveInQueue,
    clearUpcoming,
  } = usePlayerStore();
  const positionMs = usePlaybackPosition();
  const isOffline = mode === 'offline';
  const local = useLocalLibrary();
  const dispatch = useAppDispatch();
  const { user } = useAuth();
  // Signing out while it's open goes back to the queue: guests have no recent queues.
  const showRecent = useAppSelector((s) => s.ui.recentQueuesOpen) && !!user;

  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  // Pointer reorder: the pressed row's index, and its Y offset inside the row.
  const dragRef = useRef<{ index: number; startY: number; moved: boolean } | null>(null);
  // Only the upcoming rows in view are drawn; the queue can be long.
  const listRef = useRef<HTMLDivElement>(null);

  const rows = state.queue
    .map((track, index) => ({ track, index }))
    .filter((r) => !isOffline || isAvailableOffline(r.track.id));
  const played = rows.filter((r) => r.index < state.index).slice(-PLAYED_COUNT);
  const upcoming = rows.filter((r) => r.index > state.index);
  // What's listed: offline, only the songs on this device.
  const upcomingTime = listMs(upcoming.map((r) => r.track));
  // Only the exception is counted: songs that would still play with no internet.
  const onDeviceCount = rows.filter((r) => playsFrom(r.track, local) === 'local').length;

  const virtual = useVirtualRows({ count: upcoming.length, rowHeight: 48, gap: 2, scrollRef: listRef });

  const effectiveDurationMs = durationMs || currentTrack?.durationMs || 1;
  const remainingMs = Math.max(0, effectiveDurationMs - positionMs);
  const positionRatio = positionMs / effectiveDurationMs;
  const progressPercent = Math.min(100, Math.max(0, positionRatio * 100));

  const saveAsPlaylist = () => {
    requireAccount(t('queuePanel.requireAccount'), saveQueue);
  };

  const saveQueue = async () => {
    setSaving(true);
    const playlist = await saveQueueAsPlaylist(
      rows.map((r) => r.track),
      (taken) => nextQueuePlaylistName(taken, (n) => t('queuePanel.playlistName', { n })),
    );
    setSaving(false);
    if (!playlist) return;
    onClose();
    navigate(`/playlist/${playlist.id}`);
  };

  /** The queue index of the upcoming row under a pointer Y (gaps count as the row above). */
  const indexAtY = (clientY: number): number | null => {
    const rows = listRef.current?.querySelectorAll<HTMLElement>('[data-queue-row]') ?? [];
    let hit: { index: number; bottom: number } | null = null;
    for (const row of rows) {
      const rect = row.getBoundingClientRect();
      if (rect.top > clientY) break;
      hit = { index: Number(row.dataset.queueRow), bottom: rect.top + rect.height };
    }
    return hit && clientY <= hit.bottom + 4 ? hit.index : null;
  };

  // Pointer reorder from the drag handle: capture the pointer so touch drags keep tracking,
  // and remember the drop target under the finger.
  const startPointerDrag = (e: React.PointerEvent<HTMLElement>, index: number) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { index, startY: e.clientY, moved: false };
    setDragFrom(index);
    setDropAt(index);
  };

  const movePointerDrag = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    if (Math.abs(e.clientY - drag.startY) > 4) drag.moved = true;
    const at = indexAtY(e.clientY);
    if (at !== null) setDropAt(at);
  };

  const endPointerDrag = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    const to = indexAtY(e.clientY);
    if (drag.moved && to !== null && to !== drag.index) moveInQueue(drag.index, to);
    setDragFrom(null);
    setDropAt(null);
  };

  const cancelPointerDrag = () => {
    dragRef.current = null;
    setDragFrom(null);
    setDropAt(null);
  };

  /** Alt+↑/↓ on a focused upcoming row swaps it with its neighbour. */
  const reorderKeys = (e: React.KeyboardEvent, index: number) => {
    if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    const at = upcoming.findIndex((r) => r.index === index);
    const neighbour = upcoming[at + (e.key === 'ArrowUp' ? -1 : 1)];
    if (at < 0 || !neighbour) return;
    const to = neighbour.index;
    moveInQueue(index, to);
    // Keep focus on the moved row so repeated presses keep walking it.
    requestAnimationFrame(() => {
      document.querySelector<HTMLElement>(`[data-queue-play="${to}"]`)?.focus();
    });
  };

  const panel = isMobileSheet
    ? 'flex flex-col h-full w-full bg-bg text-t1 overflow-hidden'
    : cn('w-[320px] flex-none h-full bg-s0 border-l border-ln flex flex-col z-30', glass.bar);

  if (showRecent) {
    return (
      <div className={panel}>
        <RecentQueues onBack={() => dispatch(closeRecentQueues())} onClose={onClose} />
      </div>
    );
  }

  return (
    <div className={panel}>
      {/* Header */}
      <div className="flex items-center justify-between flex-none h-[60px] px-4 sm:px-5 border-b border-ln">
        <span className="text-title-l text-t1">{t('queuePanel.title')}</span>
        <div className="flex items-center gap-1">
          <IconButton
            icon="clock"
            label={t('recentQueues.title')}
            size={32}
            onClick={() => requireAccount(t('recentQueues.requireAccount'), () => dispatch(openRecentQueues()))}
          />
          <IconButton
            icon="shuffle"
            label={state.shuffle ? t('queuePanel.shuffleOn') : t('queuePanel.shuffleQueue')}
            size={32}
            active={state.shuffle}
            onClick={toggleShuffle}
          />
          <IconButton
            icon={state.repeat === 'one' ? 'repeat-one' : 'repeat'}
            label={
              state.repeat === 'one'
                ? t('queuePanel.repeatOne')
                : state.repeat === 'all'
                  ? t('queuePanel.repeatAll')
                  : t('queuePanel.repeatOff')
            }
            size={32}
            active={state.repeat !== 'off'}
            onClick={cycleRepeat}
          />
          <IconButton icon="close" label={t('queuePanel.closeQueue')} size={32} onClick={onClose} />
        </div>
      </div>

      {/* Content */}
      <div className="flex flex-col grow min-w-0 min-h-0 p-4 gap-3.5 overflow-y-auto">
        {/* Badge & count summary */}
        <div className="flex items-center gap-2 flex-none">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full text-label-s font-semibold flex-none',
              isOffline ? 'bg-goldbg text-goldtx' : 'bg-accbg text-acc',
            )}
          >
            <Icon name={isOffline ? 'smartphone' : 'cloud'} size={12} />
            {isOffline ? t('queuePanel.offlineMode') : t('queuePanel.online')}
          </span>
          <span className="text-body-s text-t3 truncate">
            {t('songs', { count: rows.length })}
            {!isOffline && onDeviceCount > 0 ? ` · ${onDeviceCount} ${t('queuePanel.onThisDevice')}` : ''}
          </span>
        </div>

        {/* Previously Played */}
        {played.length > 0 && (
          <div className="flex flex-col gap-1.5 flex-none">
            <span className="text-overline text-t3">{t('queuePanel.played')}</span>
            <div className="flex flex-col gap-0.5">
              {played.map(({ track, index }) => (
                <button
                  key={`${track.id}-${index}`}
                  type="button"
                  aria-label={t('queuePanel.trackBy', { title: track.title, artist: track.artist })}
                  className="srow p-1.5 sm:px-2 gap-2 rounded-md hover:bg-s2 transition-colors cursor-pointer opacity-60 hover:opacity-100 w-full text-left bg-transparent border-0"
                  onClick={() => playAt(index)}
                >
                  <Artwork src={trackArtwork(track, 64)} alt={track.title} variant="a2" size={36} radius="sm" />
                  <div className="flex flex-col grow gap-0.5 min-w-0">
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span className="text-label-l text-t1 truncate">{track.title}</span>
                      <SourceGlyph source={playsFrom(track, local)} />
                    </span>
                    <span className="text-label-s text-t3 truncate">{track.artist}</span>
                  </div>
                  <span className="text-mono-s text-t3 flex-none">{formatDuration(track.durationMs)}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Now Playing Card */}
        {currentTrack && (
          <div className="flex flex-col gap-2 flex-none">
            <span className="text-overline text-t3">{t('queuePanel.nowPlaying')}</span>
            <div className="srow srow-on p-2 gap-3 rounded-lg">
              <Artwork
                src={trackArtwork(currentTrack, 64)}
                alt={currentTrack.title}
                variant="a1"
                size={44}
                radius="sm"
                rings
              />
              <div className="flex flex-col grow gap-1 min-w-0">
                <span className="flex items-center gap-1.5 min-w-0">
                  <span className={cn('text-label-l truncate', isOffline ? 'text-goldtx' : 'text-acc')}>
                    {currentTrack.title}
                  </span>
                  <SourceGlyph source={playsFrom(currentTrack, local)} />
                </span>
                <div className="flex items-center gap-2">
                  <div className="track grow min-w-0">
                    <i className={isOffline ? 'bg-gold' : 'bg-acc'} style={{ width: `${progressPercent}%` }} />
                    <b style={{ left: `${progressPercent}%` }} />
                  </div>
                  <span className="text-mono-s text-t3 flex-none">-{formatDuration(remainingMs)}</span>
                </div>
              </div>
              {isMobileSheet && (
                <IconButton
                  icon={isPlaying ? 'pause' : 'play'}
                  label={isPlaying ? t('queuePanel.pause') : t('queuePanel.play')}
                  size={32}
                  disabled={isLoading}
                  onClick={togglePlay}
                />
              )}
            </div>
          </div>
        )}

        {/* Next in Queue Header */}
        <div className="flex items-center justify-between pt-2 flex-none">
          <span className="flex items-baseline gap-2 min-w-0">
            <span className="text-overline text-t3 flex-none">{t('queuePanel.nextInQueue')}</span>
            {upcoming.length > 0 && (
              <span className="text-body-s text-t3 truncate">
                {t('songs', { count: upcoming.length })}
                {upcomingTime > 0 ? ` · ${roughDuration(upcomingTime)}` : ''}
              </span>
            )}
          </span>
          {upcoming.length > 0 && (
            <button
              type="button"
              onClick={clearUpcoming}
              className={cn(
                // A 40 px tall target around the small word, without moving the header.
                'text-label-l font-medium bg-transparent border-0 cursor-pointer px-3 py-3 -mx-3 -my-3 rounded-md',
                isOffline ? 'text-goldtx hover:underline' : 'text-acc hover:underline',
              )}
            >
              {t('queuePanel.clear')}
            </button>
          )}
        </div>

        {/* Upcoming track list */}
        {rows.length === 0 ? (
          <EmptyState
            icon="list"
            title={t('queuePanel.empty')}
            description={t('queuePanel.emptyDesc')}
            action={
              <Button
                variant="acc"
                size="sm"
                onClick={() => {
                  onClose();
                  navigate('/home');
                }}
              >
                {t('queuePanel.browse')}
              </Button>
            }
          />
        ) : upcoming.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-center text-body-s text-t4">
            {t('queuePanel.noUpcomingSongs')}
          </div>
        ) : (
          <div ref={listRef} className="flex flex-col gap-0.5 overflow-y-auto grow min-w-0 min-h-[240px]">
            <div data-virtual-rows className="flex flex-col gap-0.5 shrink-0" style={virtual.style}>
              {upcoming.slice(virtual.start, virtual.end).map(({ track, index }) => (
                <div
                  key={`${track.id}-${index}`}
                  data-queue-row={index}
                  className={cn(
                    'srow p-1.5 sm:px-2 gap-2 rounded-md hover:bg-s2 transition-colors group',
                    dragFrom === index && 'opacity-40',
                    dropAt === index && dragFrom !== index && 'border-t-2 border-acc',
                  )}
                >
                  <span
                    role="button"
                    aria-label={t('queuePanel.reorder', { title: track.title })}
                    tabIndex={-1}
                    className="flex-none text-t4 cursor-grab hover:text-t2 p-1 touch-none"
                    onPointerDown={(e) => startPointerDrag(e, index)}
                    onPointerMove={movePointerDrag}
                    onPointerUp={endPointerDrag}
                    onPointerCancel={cancelPointerDrag}
                  >
                    <Icon name="menu" size={14} />
                  </span>
                  <button
                    type="button"
                    data-queue-play={index}
                    aria-label={t('queuePanel.trackBy', { title: track.title, artist: track.artist })}
                    onKeyDown={(e) => reorderKeys(e, index)}
                    className={cn(
                      'flex items-center gap-2 grow min-w-0 text-left bg-transparent border-0 cursor-pointer p-0 font-inherit text-inherit',
                      !canPlayHere(track, mode) && 'opacity-50',
                    )}
                    onClick={() => playAt(index)}
                  >
                    <Artwork src={trackArtwork(track, 64)} alt={track.title} variant="a2" size={36} radius="sm" />
                    <span className="flex flex-col grow gap-0.5 min-w-0">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span className="text-label-l text-t1 truncate">{track.title}</span>
                        <SourceGlyph source={playsFrom(track, local)} />
                      </span>
                      <span className="text-label-s text-t3 truncate">
                        {canPlayHere(track, mode) ? track.artist : t('recentQueues.notOnDevice')}
                      </span>
                    </span>
                    <span className="text-mono-s text-t3 flex-none">{formatDuration(track.durationMs)}</span>
                  </button>
                  <IconButton
                    icon="close"
                    label={t('queuePanel.removeFromQueue')}
                    size={28}
                    onClick={(e) => {
                      e.stopPropagation();
                      removeFromQueue(index);
                    }}
                    className="opacity-70 group-hover:opacity-100 flex-none"
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Footer action */}
      <div className="flex items-center gap-2 p-3 sm:p-4 border-t border-ln bg-s0/90 flex-none mt-auto">
        <Button
          variant="out"
          size="sm"
          icon="playlist"
          className="grow min-w-0 w-full"
          onClick={saveAsPlaylist}
          disabled={saving || rows.length === 0}
        >
          {t('queuePanel.saveAsPlaylist')}
        </Button>
      </div>
    </div>
  );
};
export default QueuePanel;
