import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAppSelector } from '../../store';
import { useModeStore } from '../../store/modeContext';
import { usePlayerStore } from '../../store/playerContext';
import { getRecentQueues } from '../../storage/recentQueues';
import { forgetQueue } from '../../api/recentQueues';
import { refreshRecentQueues } from '../../api/sync';
import { saveQueueAsPlaylist } from '../../api/newPlaylist';
import { canPlayHere } from '../../app/queueSteps';
import { useLocalLibrary } from '../../storage/local';
import { IconButton } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { Menu, MenuItem } from '../ui/Menu';
import Artwork, { trackArtwork } from '../music/Artwork';
import { cn } from '../../lib/cn';
import { useNetworkUp } from '../../lib/network';
import { formatRelativeTime } from '../../lib/format';
import { earlierQueues, instantName, pickSongs, type DeviceQueue } from '../../../../shared/player/recentQueues';

/** The AI needs a few seconds for a name; the list asks for it once more after this. */
const NAME_WAIT_MS = 15_000;

interface RecentQueuesProps {
  onBack: () => void;
  onClose: () => void;
}

/** The queue panel's second page: the queue playing now, and up to 10 played before it. */
const RecentQueues = ({ onBack, onClose }: RecentQueuesProps) => {
  const { t } = useTranslation(['player', 'common']);
  const navigate = useNavigate();
  const { mode: chosen } = useModeStore();
  // Without a connection only what is on this device plays, as in Offline Mode.
  const mode = useNetworkUp() ? chosen : 'offline';
  const { state, currentTrack, playRecentQueue } = usePlayerStore();
  const saved = useAppSelector((s) => s.recentQueues.items);
  useLocalLibrary(); // what can play here changes with the files on the device
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const menuRef = useRef<HTMLSpanElement>(null);

  const queues = earlierQueues(saved, state);

  useEffect(() => {
    refreshRecentQueues();
    const timer = setTimeout(() => {
      if (getRecentQueues().items.some((q) => q.nameState === 'pending')) refreshRecentQueues();
    }, NAME_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!menuFor) return;
    const onDown = (e: PointerEvent) => {
      if (!(e.target instanceof Node) || !menuRef.current?.contains(e.target)) setMenuFor(null);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [menuFor]);

  const saveAsPlaylist = async (queue: DeviceQueue) => {
    setMenuFor(null);
    const playlist = await saveQueueAsPlaylist(queue.tracks, () => queue.name);
    if (!playlist) return;
    onClose();
    navigate(`/playlist/${playlist.id}`);
  };

  const detail = (queue: DeviceQueue, here: number): string => {
    const total = queue.tracks.length;
    if (mode === 'offline') return t('recentQueues.onDevice', { here, total });
    if (here < total) return t('recentQueues.canPlay', { here, total });
    return `${t('songs', { count: queue.trackCount })} · ${formatRelativeTime(queue.lastPlayedAt)}`;
  };

  const playingName = () => {
    const entry = saved.find((q) => q.id === state.recentId);
    return entry?.name ?? instantName(state.playingFrom, pickSongs(state.queue, state.index).tracks);
  };

  return (
    <>
      <div className="flex items-center justify-between flex-none h-[60px] px-4 sm:px-5 border-b border-ln">
        <span className="flex items-center gap-2 min-w-0">
          <IconButton icon="arrow-left" label={t('common:actions.back')} size={32} onClick={onBack} />
          <span className="text-title-l text-t1 truncate">{t('recentQueues.title')}</span>
        </span>
        <IconButton icon="close" label={t('queuePanel.closeQueue')} size={32} onClick={onClose} />
      </div>

      <div className="flex flex-col grow min-w-0 min-h-0 p-4 gap-3.5 overflow-y-auto">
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
              />
              <span className="flex flex-col grow gap-1 min-w-0">
                <span className={cn('text-label-l truncate', mode === 'offline' ? 'text-goldtx' : 'text-acc')}>
                  {playingName()}
                </span>
                <span className="text-label-s text-t3 truncate">{t('songs', { count: state.queue.length })}</span>
              </span>
            </div>
          </div>
        )}

        {queues.length === 0 ? (
          <EmptyState icon="clock" title={t('recentQueues.empty')} description={t('recentQueues.emptyDesc')} />
        ) : (
          <ul className="flex flex-col gap-0.5 flex-none list-none m-0 p-0">
            {queues.map((queue, i) => {
              const here = queue.tracks.filter((track) => canPlayHere(track, mode)).length;
              const cover = queue.tracks[queue.position] ?? queue.tracks[0];
              const menuOpen = menuFor === queue.id;
              return (
                <li
                  key={queue.id}
                  className="srow relative p-1.5 sm:px-2 gap-2 rounded-md hover:bg-s2 transition-colors group"
                >
                  <button
                    type="button"
                    disabled={here === 0}
                    aria-label={t('common:card.play', { title: queue.name })}
                    className={cn(
                      'flex items-center gap-2 grow min-w-0 text-left bg-transparent border-0 p-0 font-inherit text-inherit',
                      here === 0 ? 'opacity-50 cursor-default' : 'cursor-pointer',
                    )}
                    onClick={() => {
                      playRecentQueue(queue);
                      onBack();
                    }}
                  >
                    <Artwork src={trackArtwork(cover, 64)} alt={cover.title} variant="a2" size={36} radius="sm" />
                    <span className="flex flex-col grow gap-0.5 min-w-0">
                      <span className="text-label-l text-t1 truncate">{queue.name}</span>
                      <span className="text-label-s text-t3 truncate">{detail(queue, here)}</span>
                    </span>
                  </button>
                  <span ref={menuOpen ? menuRef : undefined} className="flex-none">
                    <IconButton
                      icon="more"
                      label={t('common:card.moreOptionsFor', { title: queue.name })}
                      size={28}
                      aria-haspopup="menu"
                      aria-expanded={menuOpen}
                      onClick={() => setMenuFor(menuOpen ? null : queue.id)}
                      className="opacity-70 group-hover:opacity-100"
                    />
                    {menuOpen && (
                      <Menu
                        onClose={() => setMenuFor(null)}
                        // Up from the lower rows, so the end of the panel doesn't cut it off. Solid in
                        // Glass: the rows under it would show through (the panel is frosted already).
                        className={cn(
                          'absolute right-0 z-10 glass:bg-glass-solid-pane!',
                          i > 4 ? 'bottom-full' : 'top-full',
                        )}
                      >
                        {queue.sourceKey === null && mode === 'online' && (
                          <MenuItem icon="playlist" onClick={() => void saveAsPlaylist(queue)}>
                            {t('queuePanel.saveAsPlaylist')}
                          </MenuItem>
                        )}
                        <MenuItem
                          icon="trash"
                          danger
                          onClick={() => {
                            setMenuFor(null);
                            forgetQueue(queue.id);
                          }}
                        >
                          {t('common:actions.remove')}
                        </MenuItem>
                      </Menu>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
};
export default RecentQueues;
