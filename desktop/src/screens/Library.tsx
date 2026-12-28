import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { CAPS } from '../lib/caps';
import { useLocalLibrary, resolveLocalRefs } from '../storage/local';
import { useModeStore } from '../store/modeContext';
import { usePlayerStore } from '../store/playerContext';
import { useLibrarySongs, useMostPlayed, useLibraryAlbums, useLibraryArtists, useAuth } from '../api/hooks';
import { setFavourite, useFavouriteLookup, unlikeMany } from '../api/favourites';
import { SongTableHeader } from '../components/music/SongRow';
import { RecentQueuesList } from '../components/music/RecentQueuesList';
import Button, { IconButton } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { SkeletonRows } from '../components/ui/Skeleton';
import Icon from '../components/ui/Icon';
import { Select } from '../components/ui/Select';
import { addToPlaylistDialog, confirmDialog } from '../store/dialogs';
import { showToast } from '../store/toasts';
import { downloads as downloadsStorage } from '../storage/downloads';
import { staggerContainer } from '../lib/motion';
import { cn } from '../lib/cn';
import { useVirtualRows } from '../lib/useVirtualRows';
import { useLayout } from '../lib/layout';
import { useTranslation } from 'react-i18next';
import type { Track } from '../types';
import { TABS, sortTracks, mergeSongs, type Tab, type SortKey } from './library/helpers';
import { AlbumsTab, ArtistsTab, DownloadsTab, LocalGroupsTab, SelectionBar, SongsTab } from './library';

export { TABS, compareBy, sortTracks, mergeSongs } from './library/helpers';
export type { Tab, SortKey } from './library/helpers';

/** Each tab's name in the library catalog. */
const TAB_KEYS = {
  Songs: 'tab.songs',
  Albums: 'tab.albums',
  Artists: 'tab.artists',
  Downloads: 'tab.downloads',
  'Recent Queues': 'tab.recentQueues',
} as const satisfies Record<Tab, string>;

const Library = () => {
  const { t } = useTranslation(['library', 'common', 'player']);
  const { mode } = useModeStore();
  const { currentTrack, playTrack, playShuffled, enqueue } = usePlayerStore();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const slug = (tab: string) => tab.toLowerCase().replace(' ', '-');
  const viewParam = params.get('view');

  const isFavouritesView = viewParam === 'favourites';
  const isMostPlayedView = viewParam === 'most-played';
  const isPinnedPage = isFavouritesView || isMostPlayedView;

  // ?view=genres or ?view=folders falls back to Songs; ?view=albums/artists/downloads activates matching tab.
  const matchedTab = viewParam ? TABS.find((tab) => slug(tab) === viewParam) : undefined;
  const activeTab: Tab = matchedTab ?? 'Songs';
  const setActiveTab = (tab: Tab) => setParams(tab === 'Songs' ? {} : { view: slug(tab) }, { replace: true });
  const tabLabel = (tab: Tab): string => t(TAB_KEYS[tab]);
  // The full sidebar links every view (?view=); phones and tablets have no sidebar, so they get tabs.
  // Pinned views (Favourites, Most played) render without the tab row.
  const layout = useLayout();
  const showTabs = (layout === 'phone' || layout === 'tablet') && !isPinnedPage;
  const showBack = (layout === 'phone' || layout === 'tablet') && isPinnedPage;

  const handleBack = () => {
    if (typeof window !== 'undefined' && (window.history.state?.idx ?? 0) > 0) {
      navigate(-1);
    } else {
      navigate('/playlists');
    }
  };

  // A view opened by link may be off to the side of the tabs row: bring its tab into sight.
  const activeTabRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    activeTabRef.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [activeTab, showTabs]);
  // The song list scrolls here; only the rows in view are drawn (lib/useVirtualRows.ts).
  const listRef = useRef<HTMLDivElement>(null);

  const [sort, setSort] = useState<{ key: SortKey; desc: boolean } | null>(null);
  const [sourceFilter, setSourceFilter] = useState<'all' | 'local' | 'server'>('all');
  const [downloadedOnly, setDownloadedOnly] = useState(false);
  const [view, setView] = useState<'list' | 'grid'>('list');

  const SOURCE_FILTERS: { value: 'all' | 'local' | 'server'; label: string }[] = [
    { value: 'all', label: t('library:source.all') },
    { value: 'local', label: t('library:source.local') },
    { value: 'server', label: t('library:source.server') },
  ];
  const SORTS: { key: SortKey; label: string; desc: boolean }[] = [
    { key: 'addedAt', label: t('library:sort.recentlyAdded'), desc: true },
    { key: 'title', label: t('library:sort.title'), desc: false },
    { key: 'artist', label: t('library:sort.artist'), desc: false },
    { key: 'album', label: t('library:sort.album'), desc: false },
    { key: 'durationMs', label: t('library:sort.duration'), desc: false },
    { key: 'playCount', label: t('library:sort.mostPlayed'), desc: true },
  ];
  const isOffline = mode === 'offline';
  const { user } = useAuth();
  const isFav = useFavouriteLookup();

  // Whether the current view is account-only and the user is a guest
  const isAccountOnly = isFavouritesView || isMostPlayedView || activeTab === 'Albums' || activeTab === 'Artists';
  // Recent queues are kept for accounts only, offline too.
  const isQueuesTab = !isPinnedPage && activeTab === 'Recent Queues';
  const guestTab = !user && (isQueuesTab || (!isOffline && isAccountOnly));

  // Liked chip / view toggles filter=liked
  const isLikedView = isFavouritesView;
  const serverFilter: 'all' | 'liked' = isLikedView ? 'liked' : 'all';

  const librarySongs = useLibrarySongs({ filter: serverFilter, sort, enabled: !isOffline });
  const { data: mostPlayedData, loading: mostLoading } = useMostPlayed();
  const { data: albumsData, loading: albumsLoading, error: albumsError, refetch: refetchAlbums } = useLibraryAlbums();
  const {
    data: artistsData,
    loading: artistsLoading,
    error: artistsError,
    refetch: refetchArtists,
  } = useLibraryArtists();

  const local = useLocalLibrary();

  const downloadServerIdByLocalId = useMemo(() => {
    const map = new Map<string, string>();
    for (const [srvId, locId] of local.downloads) {
      map.set(locId, srvId);
    }
    return map;
  }, [local.downloads]);

  const isTrackLiked = useCallback(
    (t: Track, defaultLiked = false): boolean => {
      const srvLiked = t.favourite || defaultLiked;
      if (isFav(t.id, srvLiked)) return true;
      const srvId = downloadServerIdByLocalId.get(t.id);
      if (srvId && isFav(srvId, srvLiked)) return true;
      return false;
    },
    [isFav, downloadServerIdByLocalId],
  );

  // "On device" source filter and "Downloaded only" call loadAll() first (they'd lie on a partial list)
  useEffect(() => {
    if ((sourceFilter === 'local' || downloadedOnly) && librarySongs.hasMore && !isOffline) {
      void librarySongs.loadAll();
    }
  }, [sourceFilter, downloadedOnly, librarySongs.hasMore, isOffline, librarySongs.loadAll]);

  const effectiveSortKey: SortKey = sort?.key ?? 'addedAt';
  const naturalDesc = effectiveSortKey === 'addedAt' || effectiveSortKey === 'playCount';
  const effectiveDesc: boolean = sort ? sort.desc : naturalDesc;

  // Songs resolved from server + device
  let tracks: Track[] = [];
  let loading = false;

  const isSongsTab = !isPinnedPage && activeTab === 'Songs';

  if (isMostPlayedView) {
    tracks = resolveLocalRefs(mostPlayedData?.items || [], local);
    // The server sends them most played first; the sort menu and column headers reorder them.
    if (sort) tracks = sortTracks(tracks, sort.key, sort.desc);
    loading = mostLoading;
  } else if (isFavouritesView || isSongsTab) {
    if (isOffline) {
      // Offline: show only device files (no server)
      tracks = isLikedView ? local.tracks.filter((t) => isTrackLiked(t, false)) : local.tracks;
      if (sort) tracks = sortTracks(tracks, sort.key, sort.desc);
      loading = false;
    } else {
      const serverItems = resolveLocalRefs(librarySongs.items, local);

      if (isLikedView) {
        // Liked: only what the server returns (which may include local: refs)
        // Hide rows that are no longer liked using the favourites overlay
        tracks = serverItems.filter((t) => isTrackLiked(t, true));
      } else {
        // Songs (all): merge device files with server tracks.
        tracks = mergeSongs(serverItems, local.tracks, effectiveSortKey, effectiveDesc, librarySongs.hasMore);
      }

      loading = librarySongs.loading && librarySongs.items.length === 0 && local.tracks.length === 0;
    }
  }

  if (isOffline && !isSongsTab && activeTab !== 'Downloads') {
    tracks = tracks.filter((t) => t.source === 'local' || local.downloads.has(t.id));
    loading = false;
  }

  if (sourceFilter === 'local') {
    tracks = tracks.filter((t) => t.source === 'local' || local.downloads.has(t.id));
  } else if (sourceFilter === 'server') {
    tracks = tracks.filter((t) => t.source === 'server' && !local.downloads.has(t.id));
  }

  if (downloadedOnly) {
    tracks = tracks.filter((t) => t.source === 'local' || local.downloads.has(t.id));
  }

  const isTrackTab = activeTab === 'Songs' || isFavouritesView || isMostPlayedView;
  // The key goes along so Now Playing's "Playing from" follows a language switch.
  const fromKey = isLikedView ? 'library.liked' : isMostPlayedView ? 'library.mostPlayed' : TAB_KEYS[activeTab];
  const from = { kind: 'Library', name: t(fromKey), nameKey: `library:${fromKey}` };
  // Songs rows are ~58px (measured once drawn); the container is remounted (and its scroll reset) by the key below.
  const virtual = useVirtualRows({
    count: tracks.length,
    rowHeight: 58,
    gap: 2,
    scrollRef: listRef,
    deps: [activeTab, viewParam, mode, view, sourceFilter, downloadedOnly],
  });

  const sortBy = (key: SortKey) => {
    const preset = SORTS.find((s) => s.key === key)!;
    setSort((prev) => (prev?.key === key ? { key, desc: !prev.desc } : { key, desc: preset.desc }));
  };

  const headerCell = (key: SortKey, label: React.ReactNode, className?: string) => {
    const on = sort?.key === key;
    return (
      <button
        className={cn(
          'flex items-center gap-1 bg-transparent border-0 p-0 cursor-pointer text-label-s hover:text-t1',
          on ? 'text-t1' : 'text-t3',
          className,
        )}
        onClick={() => sortBy(key)}
        aria-label={t('library:sort.sortBy', { label: SORTS.find((s) => s.key === key)!.label })}
      >
        {label}
        {on && <Icon name={sort!.desc ? 'chevron-down' : 'chevron-up'} size={12} />}
      </button>
    );
  };

  const groupLocal = (key: 'album' | 'artist') => {
    const groups = new Map<string, Track[]>();
    for (const track of local.tracks) {
      const name =
        (key === 'album' ? track.album : track.artist) ||
        (key === 'album' ? t('library:empty.unknownAlbum') : t('library:empty.unknownArtist'));
      groups.set(name, [...(groups.get(name) ?? []), track]);
    }
    return [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  };

  const handlePlayAll = async () => {
    if (sourceFilter === 'local' || downloadedOnly) {
      // Filtered to device only: use already-filtered tracks (already complete)
      if (tracks.length > 0) playTrack(tracks[0], tracks, from);
    } else if (activeTab === 'Songs' && !isPinnedPage && librarySongs.hasMore) {
      const all = await librarySongs.loadAll();
      const resolved = resolveLocalRefs(all, local);
      const full = mergeSongs(resolved, local.tracks, effectiveSortKey, effectiveDesc, false);
      if (full.length > 0) playTrack(full[0], full, from);
    } else if (isFavouritesView && librarySongs.hasMore) {
      const all = await librarySongs.loadAll();
      const resolved = resolveLocalRefs(all, local).filter((t) => isTrackLiked(t, true));
      if (resolved.length > 0) playTrack(resolved[0], resolved, from);
    } else {
      if (tracks.length > 0) playTrack(tracks[0], tracks, from);
    }
  };

  const handleShuffle = async () => {
    if (sourceFilter === 'local' || downloadedOnly) {
      if (tracks.length > 0) playShuffled(tracks, from);
    } else if (activeTab === 'Songs' && !isPinnedPage && librarySongs.hasMore) {
      const all = await librarySongs.loadAll();
      const resolved = resolveLocalRefs(all, local);
      const full = mergeSongs(resolved, local.tracks, effectiveSortKey, effectiveDesc, false);
      if (full.length > 0) playShuffled(full, from);
    } else if (isFavouritesView && librarySongs.hasMore) {
      const all = await librarySongs.loadAll();
      const resolved = resolveLocalRefs(all, local).filter((t) => isTrackLiked(t, true));
      if (resolved.length > 0) playShuffled(resolved, from);
    } else {
      if (tracks.length > 0) playShuffled(tracks, from);
    }
  };

  // Multi-select state
  const [isSelecting, setIsSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [lastToggledIndex, setLastToggledIndex] = useState<number | null>(null);

  const exitSelection = useCallback(() => {
    setIsSelecting(false);
    setSelectedIds(new Set());
    setLastToggledIndex(null);
  }, []);

  // Leave selection mode when tab or sort changes
  useEffect(() => {
    exitSelection();
  }, [activeTab, sort, exitSelection]);

  // Esc leaves selection mode
  useEffect(() => {
    if (!isSelecting) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        exitSelection();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isSelecting, exitSelection]);

  const selectedTracks = useMemo(() => tracks.filter((t) => selectedIds.has(t.id)), [tracks, selectedIds]);
  const likedSelected = useMemo(
    () => selectedTracks.filter((t) => isTrackLiked(t, isLikedView)),
    [selectedTracks, isTrackLiked, isLikedView],
  );
  const downloadable = useMemo(
    () => selectedTracks.filter((t) => t.source !== 'local' && !local.downloads.has(t.id)),
    [selectedTracks, local.downloads],
  );

  const handleToggleSelect = useCallback(
    (id: string, index: number, e: React.MouseEvent) => {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (e.shiftKey && lastToggledIndex !== null) {
          const start = Math.min(lastToggledIndex, index);
          const end = Math.max(lastToggledIndex, index);
          for (let i = start; i <= end; i++) {
            if (tracks[i]) next.add(tracks[i].id);
          }
        } else {
          if (next.has(id)) {
            next.delete(id);
          } else {
            next.add(id);
          }
        }
        return next;
      });
      setLastToggledIndex(index);
    },
    [lastToggledIndex, tracks],
  );

  const allLoadedSelected = tracks.length > 0 && tracks.every((t) => selectedIds.has(t.id));
  const someLoadedSelected = tracks.some((t) => selectedIds.has(t.id));

  const handleToggleSelectAll = useCallback(() => {
    if (allLoadedSelected) {
      setSelectedIds(new Set());
      setLastToggledIndex(null);
    } else {
      setSelectedIds(new Set(tracks.map((t) => t.id)));
    }
  }, [allLoadedSelected, tracks]);

  const handleEnqueue = useCallback(() => {
    enqueue(selectedTracks);
    exitSelection();
  }, [enqueue, selectedTracks, exitSelection]);

  const handleAddToPlaylist = useCallback(() => {
    void addToPlaylistDialog(selectedTracks);
    exitSelection();
  }, [selectedTracks, exitSelection]);

  const handleDownload = useCallback(async () => {
    if (downloadable.length > 0) {
      await downloadsStorage.enqueue(downloadable);
      showToast({
        title: t('library:toast.addedToDownloads'),
        description:
          downloadable.length === 1 ? downloadable[0].title : t('common:count.songs', { count: downloadable.length }),
        icon: 'download',
        variant: 'gold',
      });
    }
    exitSelection();
  }, [downloadable, exitSelection, t]);

  const handleRemoveLiked = useCallback(async () => {
    if (likedSelected.length === 0) return;
    if (likedSelected.length > 1) {
      const ok = await confirmDialog({
        title: t('library:action.removeFromLikedTitle'),
        description: t('library:action.removeFromLikedDesc', { count: likedSelected.length }),
        confirmLabel: t('library:action.remove'),
        danger: true,
      });
      if (!ok) return;
    }
    const removed = likedSelected;
    const remove = async (): Promise<void> => {
      try {
        await unlikeMany(removed.map((tr) => tr.id));
      } catch {
        // unlikeMany already rolled the hearts back.
        showToast({
          title: t('library:trackList.couldNotRemoveFavourites'),
          description: t('library:trackList.checkConnection'),
          action: { label: t('common:actions.retry'), onClick: () => void remove() },
          icon: 'info',
        });
        return;
      }
      showToast({
        title: t('library:toast.removedFromFavourites', { count: removed.length }),
        icon: 'check',
        action: {
          label: t('common:actions.undo'),
          onClick: () => {
            Promise.all(removed.map((tr) => setFavourite(tr.id, true, tr))).catch(() =>
              showToast({ title: t('library:toast.couldNotSaveLibrary'), icon: 'info' }),
            );
          },
        },
      });
    };
    exitSelection();
    await remove();
  }, [likedSelected, exitSelection, t]);

  // Subtitle: prefer meta.total from the server, fall back to counted tracks
  const localOnlyCount = local.tracks.filter((t) => !librarySongs.items.some((s) => s.id === t.id)).length;
  const songsTotal = librarySongs.total !== null ? librarySongs.total + localOnlyCount : tracks.length;
  // The server's list failed with nothing loaded: say so rather than "0 songs" and "No songs found".
  const songsFailed =
    (isSongsTab || isFavouritesView) && !isOffline && !!librarySongs.error && librarySongs.items.length === 0;
  // No count yet: the device's songs alone would undercount.
  const songsCounting = (isSongsTab || isFavouritesView) && !isOffline && librarySongs.total === null;
  const countSubtitle = isOffline
    ? t('library:library.songsOnDevice', { count: tracks.length })
    : songsFailed
      ? t('library:error.couldNotLoadLibrary')
      : songsCounting && librarySongs.loading
        ? t('common:status.loading')
        : isLikedView
          ? t('library:library.likedSongs', { count: librarySongs.total ?? tracks.length })
          : isMostPlayedView
            ? t('library:library.songs', { count: tracks.length })
            : t('library:library.songsInLibrary', { count: songsTotal });

  const TAB_SUBTITLES: Partial<Record<Tab, string>> = {
    Albums: t('library:library.albums'),
    Artists: t('library:library.artists'),
    Downloads: t('library:library.downloads'),
    'Recent Queues': t('library:library.recentQueues'),
  };

  const heading = isLikedView
    ? t('library:library.liked')
    : isMostPlayedView
      ? t('library:library.mostPlayed')
      : tabLabel(activeTab);

  return (
    <div className="@container relative flex flex-col gap-6 overflow-hidden h-full">
      {/* Header section */}
      <div className="flex flex-col gap-4 px-4 @[480px]:px-8 pt-5 @[480px]:pt-7 flex-none">
        {/* Title row */}
        <div className="flex flex-col @[480px]:flex-row @[480px]:items-center @[480px]:justify-between gap-4">
          <div className="flex items-center gap-2">
            {showBack && (
              <IconButton
                icon="arrow-left"
                label={t('common:actions.back')}
                size={40}
                onClick={handleBack}
                className="-ml-2 text-t1 flex-none"
              />
            )}
            <div className="flex flex-col gap-1 min-w-0">
              <h1 className="text-display-m text-t1 font-semibold truncate">{heading}</h1>
              <span className="text-body-m text-t2 truncate">
                {isTrackTab ? countSubtitle : TAB_SUBTITLES[activeTab]}
              </span>
            </div>
          </div>
          {/* Action buttons (Shuffle / Play all) */}
          <div className="flex items-center gap-2.5">
            {CAPS.localLibrary && activeTab === 'Songs' && !isPinnedPage && (
              <Button variant="out" to="/settings?section=connection" icon="folder">
                {t('library:action.musicFolders')}
              </Button>
            )}
            {isTrackTab && (
              <>
                <Button
                  variant={isSelecting ? 'acc' : 'out'}
                  onClick={() => {
                    if (isSelecting) {
                      exitSelection();
                    } else {
                      setIsSelecting(true);
                      setView('list');
                    }
                  }}
                >
                  {isSelecting ? t('common:actions.cancel') : t('library:action.select')}
                </Button>
                <Button variant="out" icon="shuffle" onClick={handleShuffle} disabled={tracks.length === 0}>
                  {t('common:actions.shuffle')}
                </Button>
                <Button
                  variant={isOffline ? 'gold' : 'acc'}
                  icon="play"
                  onClick={handlePlayAll}
                  disabled={tracks.length === 0}
                >
                  {t('library:action.playAll')}
                </Button>
              </>
            )}
          </div>
        </div>

        {showTabs && (
          <div className="flex items-center gap-[4px] [border-bottom:1px_solid_var(--color-ln)] overflow-x-auto no-scrollbar">
            {TABS.map((tab) => (
              <button
                key={tab}
                className={cn(
                  'relative inline-flex items-center h-[40px] px-[14px] border-0 bg-transparent font-sans text-[14px] font-medium text-t3 no-underline cursor-pointer flex-none',
                  activeTab === tab &&
                    'text-t1 after:absolute after:left-[10px] after:right-[10px] after:bottom-[-1px] after:block after:h-[2px] after:rounded-t-[2px] after:bg-acc',
                )}
                onClick={() => setActiveTab(tab)}
                ref={activeTab === tab ? activeTabRef : undefined}
              >
                {tabLabel(tab)}
              </button>
            ))}
          </div>
        )}

        {/* Filter chips & list/grid toggle row */}
        {isTrackTab && (
          <div className="flex items-center justify-between flex-wrap gap-2">
            {/* The padding keeps the chips' larger touch area inside this scroller, which clips. */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-[10px] -my-[10px]">
              <Select
                size="sm"
                icon="sort"
                ariaLabel={t('library:sort.order')}
                value={sort?.key ?? (isMostPlayedView ? 'playCount' : 'addedAt')}
                options={SORTS.map((s) => ({ value: s.key, label: s.label }))}
                onChange={(key) => {
                  const preset = SORTS.find((s) => s.key === key);
                  setSort(preset ? { key: preset.key, desc: preset.desc } : null);
                }}
              />

              {/* Liked chip: on Songs and Liked Songs view (Most played is a page of its own) */}
              {(isSongsTab || isLikedView) && !isOffline && (
                <button
                  className={cn('chip chip-sm inline-flex items-center gap-1.5 flex-none', isLikedView && 'chip-on')}
                  // Liked Songs is a page of its own (no tabs, a Back button), so going there is a
                  // step back can undo; leaving it from its own chip goes back to Songs.
                  onClick={() => (isLikedView ? setParams({}, { replace: true }) : setParams({ view: 'favourites' }))}
                  aria-pressed={isLikedView}
                >
                  <Icon name="heart" size={13} />
                  <span>{t('library:filter.liked')}</span>
                </button>
              )}

              {/* On Songs + Favourites show source filter; Most played is server-only */}
              {(isSongsTab || isLikedView) && (
                <Select
                  size="sm"
                  ariaLabel={t('library:filter.source')}
                  value={sourceFilter}
                  options={SOURCE_FILTERS}
                  onChange={setSourceFilter}
                />
              )}

              {CAPS.offlineDownloads && (
                <button
                  className={cn('chip chip-sm inline-flex items-center gap-1.5 flex-none', downloadedOnly && 'chip-on')}
                  onClick={() => setDownloadedOnly((prev) => !prev)}
                  aria-pressed={downloadedOnly}
                >
                  <Icon name="smartphone" size={13} />
                  <span>{t('library:filter.downloadedOnly')}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-0.5">
              <IconButton
                icon="list"
                label={t('library:view.list')}
                size={28}
                active={view === 'list'}
                onClick={() => setView('list')}
              />
              <IconButton
                icon="layout-grid"
                label={t('library:view.grid')}
                size={28}
                active={view === 'grid'}
                onClick={() => setView('grid')}
              />
            </div>
          </div>
        )}

        {/* Table header */}
        {isTrackTab && view === 'list' && (
          <SongTableHeader showPlays>
            {isSelecting ? (
              <span className="flex items-center justify-end">
                <input
                  type="checkbox"
                  checked={allLoadedSelected}
                  ref={(el) => {
                    if (el) el.indeterminate = someLoadedSelected && !allLoadedSelected;
                  }}
                  onChange={handleToggleSelectAll}
                  aria-label={t('library:action.selectAll')}
                  className="w-4 h-4 rounded border-ln cursor-pointer accent-acc"
                />
              </span>
            ) : (
              <span className="text-right">#</span>
            )}
            <span />
            {/* eslint-disable i18next/no-literal-string -- headerCell's first argument is the sort key */}
            {headerCell('title', t('library:table.title'))}
            <span className="hidden @[720px]:inline">{headerCell('album', t('library:table.album'))}</span>
            <span>{t('library:table.source')}</span>
            <span className="hidden @[720px]:inline text-right">{t('library:table.plays')}</span>
            <span className="text-right flex items-center justify-end">
              {headerCell('durationMs', <Icon name="clock" size={13} />, 'justify-end')}
            </span>
            {/* eslint-enable i18next/no-literal-string */}
            <span />
          </SongTableHeader>
        )}
      </div>

      {/* Main content list/grid / downloads view */}
      {activeTab === 'Downloads' ? (
        <DownloadsTab />
      ) : (
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab + viewParam + mode + view + sourceFilter + downloadedOnly}
            ref={listRef}
            className="flex flex-col gap-0.5 px-4 @[480px]:px-8 pb-[80px] overflow-auto"
            variants={staggerContainer}
            initial="hidden"
            animate="visible"
          >
            {loading ? (
              <SkeletonRows count={6} />
            ) : guestTab ? (
              <EmptyState
                icon={isQueuesTab ? 'clock' : 'heart'}
                title={t('library:account.livesInAccount')}
                description={
                  isQueuesTab ? t('player:recentQueues.requireAccount') : t('library:account.livesInAccountDesc')
                }
                action={
                  <span className="flex gap-2">
                    <Button variant="acc" to="/signin" state={{ mode: 'signup' }}>
                      {t('library:account.create')}
                    </Button>
                    <Button variant="out" to="/signin" state={{ mode: 'signin' }}>
                      {t('library:account.signIn')}
                    </Button>
                  </span>
                }
              />
            ) : isQueuesTab ? (
              <div className="flex flex-col gap-3.5 flex-none">
                <RecentQueuesList />
              </div>
            ) : isOffline && (activeTab === 'Albums' || activeTab === 'Artists') ? (
              <LocalGroupsTab
                t={t}
                hasLocalTracks={local.tracks.length > 0}
                groups={groupLocal(activeTab === 'Albums' ? 'album' : 'artist')}
                playTrack={playTrack}
                kind={activeTab === 'Albums' ? 'album' : 'artist'}
              />
            ) : albumsError || activeTab === 'Albums' ? (
              <AlbumsTab
                t={t}
                albumsData={albumsData}
                albumsLoading={albumsLoading}
                albumsError={albumsError}
                refetchAlbums={refetchAlbums}
              />
            ) : artistsError || activeTab === 'Artists' ? (
              <ArtistsTab
                t={t}
                artistsData={artistsData}
                artistsLoading={artistsLoading}
                artistsError={artistsError}
                refetchArtists={refetchArtists}
              />
            ) : (
              <SongsTab
                t={t}
                tracks={tracks}
                view={view}
                virtual={virtual}
                currentTrack={currentTrack}
                playTrack={playTrack}
                from={from}
                isSelecting={isSelecting}
                selectedIds={selectedIds}
                onToggleSelect={handleToggleSelect}
                isMostPlayedView={isMostPlayedView}
                isLikedView={isLikedView}
                songsFailed={songsFailed}
                librarySongs={librarySongs}
                isSongsTab={isSongsTab}
                isOffline={isOffline}
                sourceFilter={sourceFilter}
                downloadedOnly={downloadedOnly}
                activeTab={activeTab}
              />
            )}
          </motion.div>
        </AnimatePresence>
      )}

      <SelectionBar
        t={t}
        isSelecting={isSelecting}
        selectedCount={selectedIds.size}
        onEnqueue={handleEnqueue}
        onAddToPlaylist={handleAddToPlaylist}
        onDownload={() => void handleDownload()}
        downloadableCount={downloadable.length}
        onRemoveLiked={() => void handleRemoveLiked()}
        likedSelectedCount={likedSelected.length}
        isOffline={isOffline}
        onExit={exitSelection}
      />
    </div>
  );
};
export default Library;
