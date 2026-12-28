import { Link, useLocation, useNavigate } from 'react-router-dom';
import { cn } from '../../lib/cn';
import { CAPS } from '../../lib/caps';
import { useModeStore } from '../../store/modeContext';
import { useNetworkUp } from '../../lib/network';
import { glass } from '../../styles/themes/glass';
import { useMyPlaylists, useSavedPlaylists, useAuth } from '../../api/hooks';
import { requireAccount } from '../../api/accountGate';
import { createPlaylistWithPrompt } from '../../api/newPlaylist';
import Icon from '../ui/Icon';
import { BrandMark } from '../ui/BrandMark';
import Button, { IconButton } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import Artwork, { playlistArtwork } from '../music/Artwork';
import { openPlaylistMenu } from '../music/TrackMenu';
import { useSyncStatus } from '../../api/sync';
import { useDownloads } from '../../storage/downloads';
import type { Playlist } from '../../types';
import { useAppDispatch, useAppSelector } from '../../store';
import { toggleSidebar } from '../../store/uiSlice';
import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';

// Every layout names and orders its sections the same: Home, Search, Library, Playlists.
// Here Library is the section below, and Playlists heads the list of playlists after it.
const NAV_ITEMS = [
  { to: '/home', icon: 'home' as const, label: 'nav.home' as const },
  { to: '/search', icon: 'search' as const, label: 'nav.search' as const },
] as const;

const LIBRARY_ITEMS = [
  { to: '/library', icon: 'music' as const, label: 'nav.songs' as const },
  { to: '/library?view=albums', icon: 'disc' as const, label: 'nav.albums' as const },
  { to: '/library?view=artists', icon: 'mic' as const, label: 'nav.artists' as const },
  { to: '/downloads', icon: 'download' as const, label: 'nav.downloads' as const },
  { to: '/library?view=recent-queues', icon: 'clock' as const, label: 'nav.recentQueues' as const },
] as const;

const playlistIcon = (kind: Playlist['kind']) => {
  if (kind === 'local') return { icon: 'smartphone' as const, cls: 'text-goldtx' };
  if (kind === 'synced') return { icon: 'sync' as const, cls: 'text-blue' };
  return { icon: 'cloud' as const, cls: 'text-acc' };
};

const artVariants = ['a1', 'a5', 'a3', 'a6', 'a2', 'a4'] as const;

const LIKED_SONGS = '/library?view=favourites';

/** Pinned above the user's playlists. Liked Songs replaces the Favourites library link. */
const PINNED = [
  {
    to: LIKED_SONGS,
    icon: 'heart' as const,
    label: 'nav.likedSongs',
    sub: 'nav.likedSongsSub',
    tile: 'bg-accbg text-acc',
  },
  {
    to: '/library?view=most-played',
    icon: 'trending' as const,
    label: 'nav.mostPlayed',
    sub: 'nav.mostPlayedSub',
    tile: 'bg-goldbg text-goldtx',
  },
] as const;

const Sidebar = () => {
  const { t } = useTranslation('common');
  const location = useLocation();
  const navigate = useNavigate();
  const { mode } = useModeStore();
  const { data: playlistsData, loading: playlistsLoading } = useMyPlaylists();
  const { data: savedPlaylistsData } = useSavedPlaylists();
  const { user } = useAuth();
  const collapsed = useAppSelector((s) => s.ui.sidebarCollapsed);
  const dispatch = useAppDispatch();

  /** Collapsed, every row is icon-only: its name moves to a tooltip beside the rail. */
  const tip = (label: string) =>
    collapsed ? { 'data-tip': label, 'data-tip-side': 'right', 'aria-label': label } : {};
  const online = !CAPS.offlineMode || mode === 'online';
  // Online mode with no network says so, instead of a cheerful "Online" over failing requests.
  const networkUp = useNetworkUp();
  const sync = useSyncStatus();
  const { activeCount: downloading } = useDownloads();
  const syncTip = sync.syncing
    ? t('connection.tipSyncing')
    : sync.pending
      ? t('connection.tipSyncPending')
      : t('connection.tipSynced');
  const syncStatus = sync.syncing
    ? t('connection.statusSyncing')
    : sync.pending
      ? t('connection.statusSyncPending')
      : t('connection.statusSynced');

  const playlists: Playlist[] = playlistsData?.items || [];
  const savedPlaylists = savedPlaylistsData?.items || [];

  const isActive = (to: string) => {
    if (to === '/playlists') return location.pathname.startsWith('/playlist');
    return location.pathname === to || (to !== '/home' && to !== '/library' && location.pathname.startsWith(to + '/'));
  };

  const handleCreatePlaylist = () => requireAccount(i18n.t('library:account.createPlaylists'), createPlaylist);

  const createPlaylist = async () => {
    const created = await createPlaylistWithPrompt();
    if (created) navigate(`/playlist/${created.id}`);
  };

  return (
    <aside
      // border-*-1, not border-*: Brutal's 2px .border-r/.border-b/.border-t rule must miss the bars (1px).
      className={cn(
        'flex flex-none flex-col border-r-1 border-r-ln bg-s0 transition-[width] duration-200 ease-out overflow-hidden',
        collapsed ? 'w-[72px]' : 'w-[260px]',
        glass.bar,
      )}
    >
      <div
        className={cn(
          'flex items-center gap-2.5 flex-none border-b border-ln h-16',
          collapsed ? 'justify-center' : 'pl-[18px] pr-3',
        )}
      >
        {!collapsed && (
          <>
            <BrandMark size={28} themed className="flex-none" />
            <span className="text-title-l text-t1 tracking-tight grow min-w-0">Sonare</span>
          </>
        )}
        <IconButton
          icon={collapsed ? 'sidebar-open' : 'sidebar-close'}
          label={collapsed ? t('shell.expandSidebar') : t('shell.collapseSidebar')}
          kbd="Ctrl B"
          size={32}
          aria-expanded={!collapsed}
          onClick={() => dispatch(toggleSidebar())}
        />
      </div>

      {/* Nav, library links and playlists scroll as one, so a short window still reaches
      every playlist instead of squeezing that list to a sliver. */}
      <div className="flex flex-col grow min-w-0 min-h-0 overflow-y-auto overflow-x-hidden">
        <nav aria-label={t('nav.main')} className="flex flex-col flex-none py-3 px-2.5 gap-0.5">
          {NAV_ITEMS.map((item) => {
            const label = t(item.label);
            return (
              <Link
                key={item.to}
                to={item.to}
                aria-current={isActive(item.to) ? 'page' : undefined}
                className={cn('sitem', collapsed && 'justify-center px-0', isActive(item.to) && 'on')}
                {...tip(label)}
              >
                <Icon name={item.icon} size={18} />
                {!collapsed && label}
              </Link>
            );
          })}
        </nav>

        <hr className="hr" />

        <div className="flex flex-col flex-none pt-3 px-2.5 pb-1.5 gap-0.5">
          {!collapsed && <span className="text-overline text-t3 px-3 pb-2">{t('shell.library')}</span>}
          {LIBRARY_ITEMS.filter((item) => {
            if (item.to === '/downloads' && !CAPS.downloads) return false;
            return true;
          }).map((item) => {
            const label = t(item.label);
            return (
              <Link
                key={item.to}
                to={item.to}
                aria-current={location.pathname + location.search === item.to ? 'page' : undefined}
                className={cn(
                  'sitem',
                  collapsed && 'justify-center px-0',
                  location.pathname + location.search === item.to && 'on',
                )}
                {...tip(label)}
              >
                <Icon name={item.icon} size={18} />
                {!collapsed && label}
                {!collapsed && item.to === '/downloads' && downloading > 0 && (
                  <span
                    className="ml-auto text-label-s text-acc font-mono"
                    aria-label={t('nav.downloading', { count: downloading })}
                  >
                    {downloading}
                  </span>
                )}
              </Link>
            );
          })}
        </div>

        <hr className="hr" />

        <div className="flex flex-col flex-none py-3 px-2.5 gap-0.5">
          <div className={cn('flex items-center gap-1 pb-1', collapsed ? 'flex-col' : 'pr-1')}>
            <Link
              to="/playlists"
              aria-current={isActive('/playlists') ? 'page' : undefined}
              className={cn('sitem grow min-w-0', collapsed && 'justify-center px-0', isActive('/playlists') && 'on')}
              {...tip(t('nav.playlists'))}
            >
              <Icon name="playlist" size={18} />
              {!collapsed && t('nav.playlists')}
            </Link>
            <IconButton
              icon="plus"
              label={t('nav.newPlaylist')}
              size={28}
              onClick={handleCreatePlaylist}
              data-tip-side={collapsed ? 'right' : undefined}
            />
          </div>

          <div className="flex flex-col gap-0.5">
            {PINNED.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                aria-current={location.pathname + location.search === item.to ? 'page' : undefined}
                className={cn(
                  'sitem h-11',
                  collapsed && 'justify-center px-0',
                  location.pathname + location.search === item.to && 'on',
                )}
                {...tip(t(item.label))}
              >
                <span
                  className={cn('art-r-xs flex items-center justify-center flex-none w-[30px] h-[30px]', item.tile)}
                >
                  <Icon name={item.icon} size={15} />
                </span>
                {!collapsed && (
                  <span className="flex flex-col grow gap-px min-w-0">
                    <span className="text-label-l text-t1 truncate">{t(item.label)}</span>
                    <span className="text-label-s text-t3 truncate">{t(item.sub)}</span>
                  </span>
                )}
              </Link>
            ))}
            {playlistsLoading ? (
              Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="sitem h-11 animate-pulse bg-s4 rounded" />
              ))
            ) : !user ? null : playlists.length === 0 && savedPlaylists.length === 0 ? (
              !collapsed && (
                <EmptyState
                  icon="playlist"
                  title={t('connection.playlistsNo')}
                  description={t('connection.playlistsNoDesc')}
                  action={
                    <Button variant="out" size="sm" icon="plus" onClick={handleCreatePlaylist}>
                      {t('nav.newPlaylist')}
                    </Button>
                  }
                />
              )
            ) : (
              <>
                {playlists.map((pl, i) => {
                  const { icon, cls } = playlistIcon(pl.kind);
                  return (
                    <Link
                      key={pl.id}
                      to={`/playlist/${pl.id}`}
                      aria-current={location.pathname === `/playlist/${pl.id}` ? 'page' : undefined}
                      className={cn(
                        'sitem h-11',
                        collapsed && 'justify-center px-0',
                        location.pathname === `/playlist/${pl.id}` && 'on',
                      )}
                      onContextMenu={(e) => openPlaylistMenu(pl, e)}
                      {...tip(pl.name)}
                    >
                      <Artwork
                        src={playlistArtwork(pl, 64)}
                        alt={pl.name}
                        variant={artVariants[i % artVariants.length]}
                        size={30}
                        radius="xs"
                      />
                      {!collapsed && (
                        <>
                          <span className="flex flex-col grow gap-px min-w-0">
                            <span className="text-label-l text-t1 truncate">{pl.name}</span>
                            <span className="text-label-s text-t3 truncate">
                              {pl.trackCount !== null
                                ? t('shell.playlistKindCount', {
                                    kind: t(`playlistKind.${pl.kind}`),
                                    tracks: pl.trackCount,
                                  })
                                : t(`playlistKind.${pl.kind}`)}
                            </span>
                          </span>
                          <span className={cn('flex-none', cls)}>
                            <Icon name={icon} size={14} />
                          </span>
                        </>
                      )}
                    </Link>
                  );
                })}
                {savedPlaylists.map((pl, i) => (
                  <Link
                    key={pl.id}
                    to={`/playlist/${pl.id}`}
                    aria-current={location.pathname === `/playlist/${pl.id}` ? 'page' : undefined}
                    className={cn(
                      'sitem h-11',
                      collapsed && 'justify-center px-0',
                      location.pathname === `/playlist/${pl.id}` && 'on',
                    )}
                    {...tip(pl.name)}
                  >
                    <Artwork
                      src={playlistArtwork(pl, 64)}
                      alt={pl.name}
                      variant={artVariants[(playlists.length + i) % artVariants.length]}
                      size={30}
                      radius="xs"
                    />
                    {!collapsed && (
                      <>
                        <span className="flex flex-col grow gap-px min-w-0">
                          <span className="text-label-l text-t1 truncate">{pl.name}</span>
                          <span className="text-label-s text-t3 truncate">
                            {pl.owner}
                            {pl.trackCount !== null ? `${pl.owner ? ' · ' : ''}${pl.trackCount}` : ''}
                          </span>
                        </span>
                        <span className="flex-none text-acc" title={t('source.savedFromYoutube')}>
                          <Icon name="cloud" size={14} />
                        </span>
                      </>
                    )}
                  </Link>
                ))}
              </>
            )}
          </div>
        </div>
      </div>

      <div className={cn('flex flex-col flex-none border-t border-ln', collapsed ? 'items-center py-4' : 'p-3')}>
        {online && !networkUp ? (
          <div className={cn(collapsed ? 'flex p-2' : 'offstrip')} {...tip(t('connection.noInternetTip'))}>
            <span className="dot dot-gold" />
            {!collapsed && (
              <span className="flex flex-col grow min-w-0 gap-px">
                <span className="text-label-s font-medium tracking-[0.4px] text-goldtx">
                  {user ? t('connection.noInternet') : t('connection.noInternetGuest')}
                </span>
                <span className="text-label-s text-t3">
                  {CAPS.offlineMode ? t('connection.musicOnDevice') : t('connection.songsNeedInternet')}
                </span>
              </span>
            )}
          </div>
        ) : online && !user ? (
          <div className={cn(collapsed ? 'flex p-2' : 'onstrip')} {...tip(t('connection.onlineGuestTip'))}>
            <span className="dot dot-acc" />
            {!collapsed && (
              <span className="flex flex-col grow min-w-0 gap-px">
                <span className="text-label-s font-medium tracking-[0.4px] text-acc">
                  {t('connection.onlineGuest')}
                </span>
                <span className="text-label-s text-t3">{t('connection.listeningWithoutAccount')}</span>
              </span>
            )}
          </div>
        ) : (
          <div
            className={cn(collapsed ? 'flex p-2' : 'onstrip', !collapsed && !online && 'offstrip')}
            {...tip(online ? syncTip : t('connection.offlineModeTip'))}
          >
            <span className={cn('dot', online ? 'dot-acc' : 'dot-gold')} />
            {!collapsed && (
              <span className="flex flex-col grow min-w-0 gap-px">
                <span className={cn('text-label-s font-medium tracking-[0.4px]', online ? 'text-acc' : 'text-goldtx')}>
                  {online ? syncStatus : t('connection.offlineMode')}
                </span>
                <span className="text-label-s text-t3">
                  {!online
                    ? t('connection.musicOnDeviceOnly')
                    : sync.pending
                      ? t('connection.playsWaiting', { count: sync.pending })
                      : t('connection.connected')}
                </span>
              </span>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
export default Sidebar;
