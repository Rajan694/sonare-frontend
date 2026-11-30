import { Link, useLocation, useNavigate } from 'react-router-dom';
import { cn } from '../../lib/cn';
import { CAPS } from '../../lib/caps';
import { useModeStore } from '../../store/modeContext';
import { useNetworkUp } from '../../lib/network';
import { useMyPlaylists, useSavedPlaylists, useAuth } from '../../api/hooks';
import { requireAccount } from '../../api/accountGate';
import { createPlaylistWithPrompt } from '../../api/newPlaylist';
import Icon from '../ui/Icon';
import { BrandMark } from '../ui/BrandMark';
import { IconButton } from '../ui/Button';
import Artwork from '../music/Artwork';
import { openPlaylistMenu } from '../music/TrackMenu';
import { useSyncStatus } from '../../api/sync';
import { useDownloads } from '../../storage/downloads';
import type { Playlist } from '../../types';
import { useAppDispatch, useAppSelector } from '../../store';
import { toggleSidebar } from '../../store/uiSlice';

// Every layout names and orders its sections the same: Home, Search, Library, Playlists.
// Here Library is the section below, and Playlists heads the list of playlists after it.
const NAV_ITEMS = [
  { to: '/home', icon: 'home' as const, label: 'Home' },
  { to: '/search', icon: 'search' as const, label: 'Search' },
] as const;

const LIBRARY_ITEMS = [
  { to: '/library', icon: 'music' as const, label: 'Songs' },
  { to: '/library?view=albums', icon: 'disc' as const, label: 'Albums' },
  { to: '/library?view=artists', icon: 'mic' as const, label: 'Artists' },
  { to: '/downloads', icon: 'download' as const, label: 'Downloads' },
] as const;

const playlistIcon = (kind: Playlist['kind']) => {
  if (kind === 'local') return { icon: 'smartphone' as const, cls: 'text-gold' };
  if (kind === 'synced') return { icon: 'sync' as const, cls: 'text-blue' };
  return { icon: 'cloud' as const, cls: 'text-acc' };
};

const artVariants = ['a1', 'a5', 'a3', 'a6', 'a2', 'a4'] as const;

const LIKED_SONGS = '/library?view=favourites';

/** Pinned above the user's playlists. Liked Songs replaces the Favourites library link. */
const PINNED = [
  { to: LIKED_SONGS, icon: 'heart' as const, label: 'Liked Songs', sub: 'Your favourites', tile: 'bg-accbg text-acc' },
  {
    to: '/library?view=most-played',
    icon: 'trending' as const,
    label: 'Most played',
    sub: 'Your top tracks',
    tile: 'bg-goldbg text-gold',
  },
] as const;

const Sidebar = () => {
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
  const syncLabel = sync.syncing ? 'Syncing' : sync.pending ? 'Sync pending' : 'Synced';

  const playlists: Playlist[] = playlistsData?.items || [];
  const savedPlaylists = savedPlaylistsData?.items || [];

  const isActive = (to: string) => {
    if (to === '/playlists') return location.pathname.startsWith('/playlist');
    return location.pathname === to || (to !== '/home' && to !== '/library' && location.pathname.startsWith(to + '/'));
  };

  const handleCreatePlaylist = () => requireAccount('Create a free account to make playlists.', createPlaylist);

  const createPlaylist = async () => {
    const created = await createPlaylistWithPrompt();
    if (created) navigate(`/playlist/${created.id}`);
  };

  return (
    // Width is inline: .side (sonare.css) is unlayered and would beat a Tailwind width class.
    <aside
      className="side transition-[width] duration-200 ease-out overflow-hidden"
      style={{ width: collapsed ? 72 : 260 }}
    >
      <div
        className={cn(
          'flex items-center gap-2.5 flex-none border-b border-ln h-16',
          collapsed ? 'justify-center' : 'pl-[18px] pr-3',
        )}
      >
        {!collapsed && (
          <>
            <BrandMark size={28} className="flex-none" />
            <span className="text-title-l text-t1 tracking-tight grow">Sonare</span>
          </>
        )}
        <IconButton
          icon={collapsed ? 'sidebar-open' : 'sidebar-close'}
          label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          kbd="Ctrl B"
          size={32}
          aria-expanded={!collapsed}
          onClick={() => dispatch(toggleSidebar())}
        />
      </div>

      {/* Nav, library links and playlists scroll as one, so a short window still reaches
      every playlist instead of squeezing that list to a sliver. */}
      <div className="flex flex-col grow min-h-0 overflow-y-auto overflow-x-hidden">
        <nav aria-label="Main" className="flex flex-col flex-none py-3 px-2.5 gap-0.5">
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={cn('sitem', collapsed && 'justify-center px-0', isActive(item.to) && 'on')}
              {...tip(item.label)}
            >
              <Icon name={item.icon} size={18} />
              {!collapsed && item.label}
            </Link>
          ))}
        </nav>

        <hr className="hr mx-4 my-1" />

        <div className="flex flex-col flex-none pt-3 px-2.5 pb-1.5 gap-0.5">
          {!collapsed && <span className="text-overline text-t3 px-3 pb-2">Library</span>}
          {LIBRARY_ITEMS.filter((item) => {
            if (item.to === '/downloads' && !CAPS.downloads) return false;
            return true;
          }).map((item) => (
            <Link
              key={item.label}
              to={item.to}
              className={cn(
                'sitem',
                collapsed && 'justify-center px-0',
                location.pathname + location.search === item.to && 'on',
              )}
              {...tip(item.label)}
            >
              <Icon name={item.icon} size={18} />
              {!collapsed && item.label}
              {!collapsed && item.to === '/downloads' && downloading > 0 && (
                <span className="ml-auto text-label-s text-acc font-mono" aria-label={`${downloading} downloading`}>
                  {downloading}
                </span>
              )}
            </Link>
          ))}
        </div>

        <hr className="hr mx-4 my-1" />

        <div className="flex flex-col flex-none py-3 px-2.5 gap-0.5">
          <div className={cn('flex items-center gap-1 pb-1', collapsed ? 'flex-col' : 'pr-1')}>
            <Link
              to="/playlists"
              className={cn('sitem grow', collapsed && 'justify-center px-0', isActive('/playlists') && 'on')}
              {...tip('Playlists')}
            >
              <Icon name="playlist" size={18} />
              {!collapsed && 'Playlists'}
            </Link>
            <IconButton
              icon="plus"
              label="New playlist"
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
                className={cn(
                  'sitem h-11',
                  collapsed && 'justify-center px-0',
                  location.pathname + location.search === item.to && 'on',
                )}
                {...tip(item.label)}
              >
                <span
                  className={cn('art-r-xs flex items-center justify-center flex-none w-[30px] h-[30px]', item.tile)}
                >
                  <Icon name={item.icon} size={15} />
                </span>
                {!collapsed && (
                  <span className="flex flex-col grow gap-px min-w-0">
                    <span className="text-label-l text-t1 truncate">{item.label}</span>
                    <span className="text-label-s text-t3 truncate">{item.sub}</span>
                  </span>
                )}
              </Link>
            ))}
            {playlistsLoading ? (
              Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="sitem h-11 animate-pulse bg-s2/30 rounded" />
              ))
            ) : !user ? null : playlists.length === 0 && savedPlaylists.length === 0 ? (
              !collapsed && <span className="text-body-s text-t3 px-3 py-2">No playlists created</span>
            ) : (
              <>
                {playlists.map((pl, i) => {
                  const { icon, cls } = playlistIcon(pl.kind);
                  return (
                    <Link
                      key={pl.id}
                      to={`/playlist/${pl.id}`}
                      className={cn('sitem h-11', collapsed && 'justify-center px-0')}
                      onContextMenu={(e) => openPlaylistMenu(pl, e)}
                      {...tip(pl.name)}
                    >
                      <Artwork
                        src={pl.thumbnail || `/api/v1/playlists/${pl.id}/artwork?size=64`}
                        alt={pl.name}
                        variant={artVariants[i % artVariants.length]}
                        size={30}
                        radius="xs"
                      />
                      {!collapsed && (
                        <>
                          <span className="flex flex-col grow gap-px min-w-0">
                            <span className="text-label-l text-t1 truncate">{pl.name}</span>
                            <span className="text-label-s text-t3 truncate capitalize">
                              {`${pl.kind}${pl.trackCount !== null ? ` · ${pl.trackCount}` : ''}`}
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
                    className={cn('sitem h-11', collapsed && 'justify-center px-0')}
                    {...tip(pl.name)}
                  >
                    <Artwork
                      src={pl.thumbnail || `/api/v1/playlists/${pl.id}/artwork?size=64`}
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
                            {pl.owner || 'YouTube'}
                            {pl.trackCount !== null ? ` · ${pl.trackCount}` : ''}
                          </span>
                        </span>
                        <span className="flex-none text-acc" title="Saved from YouTube">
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
          <div className={cn(collapsed ? 'flex p-2' : 'offstrip')} {...tip('No internet connection')}>
            <span className="dot dot-gold" />
            {!collapsed && (
              <span className="flex flex-col grow gap-px">
                <span className="text-label-s font-medium tracking-[0.4px] text-gold">
                  {user ? 'NO INTERNET' : 'NO INTERNET · GUEST'}
                </span>
                <span className="text-label-s text-t3">
                  {CAPS.offlineMode ? 'Music on this device still plays' : 'Songs need internet to play'}
                </span>
              </span>
            )}
          </div>
        ) : online && !user ? (
          <div className={cn(collapsed ? 'flex p-2' : 'onstrip')} {...tip('Online · Guest')}>
            <span className="dot dot-acc" />
            {!collapsed && (
              <span className="flex flex-col grow gap-px">
                <span className="text-label-s font-medium tracking-[0.4px] text-acc">ONLINE · GUEST</span>
                <span className="text-label-s text-t3">Listening without an account</span>
              </span>
            )}
          </div>
        ) : (
          <div
            className={cn(collapsed ? 'flex p-2' : 'onstrip', !collapsed && !online && 'offstrip')}
            {...tip(online ? `Online · ${syncLabel}` : 'Offline Mode · music on this device')}
          >
            <span className={cn('dot', online ? 'dot-acc' : 'dot-gold')} />
            {!collapsed && (
              <span className="flex flex-col grow gap-px">
                <span className={cn('text-label-s font-medium tracking-[0.4px]', online ? 'text-acc' : 'text-gold')}>
                  {online ? `ONLINE · ${syncLabel.toUpperCase()}` : 'OFFLINE MODE'}
                </span>
                <span className="text-label-s text-t3">
                  {!online
                    ? 'Music on this device only'
                    : sync.pending
                      ? `${sync.pending} ${sync.pending === 1 ? 'play' : 'plays'} waiting to sync`
                      : 'Connected'}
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
