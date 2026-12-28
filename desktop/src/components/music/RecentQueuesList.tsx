import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
import Artwork, { trackArtwork } from './Artwork';
import { playingQueueName, queueName } from '../../i18n';
import { cn } from '../../lib/cn';
import { useNetworkUp } from '../../lib/network';
import { formatRelativeTime } from '../../lib/format';
import { freePlaylistName } from '../../../../shared/player/playlistNames';
import { earlierQueues, ownSongCount, type DeviceQueue } from '../../../../shared/player/recentQueues';

/** The open list looks at the clock this often ("5 minutes ago"), and for names the AI still owes. */
const TICK_MS = 15_000;
/** The AI needs a few seconds for a name; after this many looks it isn't coming soon. */
const NAME_LOOKS = 4;

interface RowMenuProps {
  /** The row's ⋯ button. */
  anchor: HTMLElement;
  onClose: () => void;
  children: React.ReactNode;
}

/**
 * A row's menu, at its button but outside the list: the panel scrolls, and would cut the menu of a
 * lower row off. Opens upwards where there is no room below.
 */
const RowMenu = ({ anchor, onClose, children }: RowMenuProps) => {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: 0, top: 0 });

  useLayoutEffect(() => {
    const menu = ref.current?.getBoundingClientRect();
    if (!menu) return;
    const button = anchor.getBoundingClientRect();
    const below = button.bottom + 4;
    const fits = below + menu.height <= window.innerHeight - 8;
    setPos({
      left: Math.max(8, Math.min(button.right, window.innerWidth - 8) - menu.width),
      top: fits ? below : Math.max(8, button.top - 4 - menu.height),
    });
  }, [anchor]);

  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (e.target instanceof Node && (ref.current?.contains(e.target) || anchor.contains(e.target))) return;
      close.current();
    };
    // It doesn't move along with its row.
    const onMoved = () => close.current();
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('scroll', onMoved, true);
    window.addEventListener('resize', onMoved);
    window.addEventListener('blur', onMoved);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('scroll', onMoved, true);
      window.removeEventListener('resize', onMoved);
      window.removeEventListener('blur', onMoved);
    };
  }, [anchor]);

  return createPortal(
    <div ref={ref} className="fixed z-[70]" style={pos}>
      <Menu
        onClose={() => {
          onClose();
          anchor.focus();
        }}
        // Solid in Glass: the rows under it would show through (the panel is frosted already).
        className="glass:bg-glass-solid-pane!"
      >
        {children}
      </Menu>
    </div>,
    document.body,
  );
};

interface RecentQueuesListProps {
  /** A queue from the list started playing. */
  onPlayed?: () => void;
  /** A queue became a playlist, whose page opens next. */
  onSaved?: () => void;
}

/** The queue playing now, and up to 10 played before it: in the queue panel and in the Library. */
export const RecentQueuesList = ({ onPlayed, onSaved }: RecentQueuesListProps) => {
  const { t } = useTranslation(['player', 'common']);
  const navigate = useNavigate();
  const { mode: chosen } = useModeStore();
  // Without a connection only what is on this device plays, as in Offline Mode.
  const mode = useNetworkUp() ? chosen : 'offline';
  const { state, currentTrack, playRecentQueue } = usePlayerStore();
  const saved = useAppSelector((s) => s.recentQueues.items);
  useLocalLibrary(); // what can play here changes with the files on the device
  const [menu, setMenu] = useState<{ id: string; anchor: HTMLElement } | null>(null);
  const [, setTick] = useState(0);

  const queues = earlierQueues(saved, state);

  useEffect(() => {
    refreshRecentQueues();
    let looks = 0;
    const timer = setInterval(() => {
      setTick((n) => n + 1);
      if (looks >= NAME_LOOKS || !getRecentQueues().items.some((q) => q.nameState === 'pending')) return;
      looks += 1;
      refreshRecentQueues();
    }, TICK_MS);
    return () => clearInterval(timer);
  }, []);

  const closeMenu = () => setMenu(null);

  const saveAsPlaylist = async (queue: DeviceQueue) => {
    closeMenu();
    const playlist = await saveQueueAsPlaylist(queue.tracks, (taken) => freePlaylistName(queueName(queue), taken));
    if (!playlist) return;
    onSaved?.();
    navigate(`/playlist/${playlist.id}`);
  };

  const detail = (queue: DeviceQueue, here: number): string => {
    const total = queue.tracks.length;
    if (mode === 'offline') return t('recentQueues.onDevice', { here, total });
    if (here < total) return t('recentQueues.canPlay', { here, total });
    return `${t('songs', { count: queue.trackCount })} · ${formatRelativeTime(queue.lastPlayedAt)}`;
  };

  return (
    <>
      {currentTrack && (
        <div className="flex flex-col gap-2 flex-none">
          <span className="text-overline text-t3">{t('queuePanel.nowPlaying')}</span>
          <div className="srow srow-on p-1.5 sm:px-2 gap-2 rounded-md">
            <Artwork src={trackArtwork(currentTrack, 64)} alt={currentTrack.title} variant="a1" size={36} radius="sm" />
            <span className="flex flex-col grow gap-0.5 min-w-0">
              <span className={cn('text-label-l truncate', mode === 'offline' ? 'text-goldtx' : 'text-acc')}>
                {playingQueueName(state, saved)}
              </span>
              <span className="text-label-s text-t3 truncate">{t('songs', { count: ownSongCount(state) })}</span>
            </span>
          </div>
        </div>
      )}

      {queues.length === 0 ? (
        <EmptyState icon="clock" title={t('recentQueues.empty')} description={t('recentQueues.emptyDesc')} />
      ) : (
        <ul className="flex flex-col gap-0.5 flex-none list-none m-0 p-0">
          {queues.map((queue) => {
            const name = queueName(queue);
            const here = queue.tracks.filter((track) => canPlayHere(track, mode)).length;
            const cover = queue.tracks[queue.position] ?? queue.tracks[0];
            const menuOpen = menu?.id === queue.id;
            return (
              <li key={queue.id} className="srow p-1.5 sm:px-2 gap-2 rounded-md hover:bg-s2 transition-colors group">
                <button
                  type="button"
                  disabled={here === 0}
                  aria-label={t('common:card.play', { title: name })}
                  className={cn(
                    'flex items-center gap-2 grow min-w-0 text-left bg-transparent border-0 p-0 font-inherit text-inherit',
                    here === 0 ? 'opacity-50 cursor-default' : 'cursor-pointer',
                  )}
                  onClick={() => {
                    playRecentQueue(queue);
                    onPlayed?.();
                  }}
                >
                  <Artwork src={trackArtwork(cover, 64)} alt={cover.title} variant="a2" size={36} radius="sm" />
                  <span className="flex flex-col grow gap-0.5 min-w-0">
                    <span className="text-label-l text-t1 truncate">{name}</span>
                    <span className="text-label-s text-t3 truncate">{detail(queue, here)}</span>
                  </span>
                </button>
                <span className="flex-none">
                  <IconButton
                    icon="more"
                    label={t('common:card.moreOptionsFor', { title: name })}
                    size={28}
                    aria-haspopup="menu"
                    aria-expanded={menuOpen}
                    onClick={(e) => setMenu(menuOpen ? null : { id: queue.id, anchor: e.currentTarget })}
                    className="opacity-70 group-hover:opacity-100"
                  />
                  {menuOpen && (
                    <RowMenu anchor={menu.anchor} onClose={closeMenu}>
                      {queue.sourceKey === null && mode === 'online' && (
                        <MenuItem icon="playlist" onClick={() => void saveAsPlaylist(queue)}>
                          {t('queuePanel.saveAsPlaylist')}
                        </MenuItem>
                      )}
                      <MenuItem
                        icon="trash"
                        danger
                        onClick={() => {
                          closeMenu();
                          forgetQueue(queue);
                        }}
                      >
                        {t('common:actions.remove')}
                      </MenuItem>
                    </RowMenu>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
};
