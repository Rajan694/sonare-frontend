import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { CAPS } from '../lib/caps';
import { useLocalLibrary, resolveLocalRefs } from '../storage/local';
import { useModeStore } from '../store/modeContext';
import { usePlayerStore } from '../store/playerContext';
import { useLibrarySongs, useMostPlayed, useLibraryAlbums, useLibraryArtists, useAuth } from '../api/hooks';
import { loadErrorMessage } from '../api/api';
import { setFavourite, useFavouriteLookup, unlikeMany } from '../api/favourites';
import SongRow, { SongTableHeader } from '../components/music/SongRow';
import { Card } from '../components/ui/Card';
import Artwork, { trackArtwork, artVariantAt } from '../components/music/Artwork';
import Button, { IconButton } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import Icon from '../components/ui/Icon';
import { Select } from '../components/ui/Select';
import LoadMore from '../components/ui/LoadMore';
import { addToPlaylistDialog, confirmDialog } from '../store/dialogs';
import { showToast } from '../store/toasts';
import { downloads as downloadsStorage } from '../storage/downloads';
import { DownloadsView } from '../components/downloads/DownloadsView';
import { staggerContainer, transition } from '../lib/motion';
import { cn } from '../lib/cn';
import { useVirtualRows } from '../lib/useVirtualRows';
import { useLayout } from '../lib/layout';
import { useTranslation } from 'react-i18next';
import type { Track } from '../types';

// Folders live in Settings > Connection mode (/settings?section=connection), opened from the Songs tab's Folders button.
// Genres live in Search ("Browse categories"); the Library no longer has a Genres tab.
// Phone and tablet tabs: Songs, Albums, Artists, Downloads (when CAPS.downloads is enabled).
const TABS_WITH_DOWNLOADS = ['Songs', 'Albums', 'Artists', 'Downloads'] as const;
const TABS_WITHOUT_DOWNLOADS = ['Songs', 'Albums', 'Artists'] as const;
export const TABS = CAPS.downloads ? TABS_WITH_DOWNLOADS : TABS_WITHOUT_DOWNLOADS;
export type Tab = (typeof TABS)[number];

type SortKey = 'addedAt' | 'title' | 'artist' | 'album' | 'durationMs' | 'playCount';

/** Compare two tracks by key. Missing values sort last regardless of direction. */
export const compareBy =
  (key: SortKey, desc: boolean = false) =>
  (a: Track, b: Track): number => {
    const va = a[key];
    const vb = b[key];
    const aMissing = va === undefined || va === null || va === '';
    const bMissing = vb === undefined || vb === null || vb === '';
    if (aMissing && bMissing) return 0;
    if (aMissing) return 1;
    if (bMissing) return -1;
    const res =
      typeof va === 'number' && typeof vb === 'number'
        ? va - vb
        : String(va).localeCompare(String(vb), undefined, { sensitivity: 'base' });
    return desc ? -res : res;
  };

/** Client-side sort for device-local files using compareBy. */
export const sortTracks = (list: Track[], key: SortKey, desc: boolean): Track[] => {
  return [...list].sort(compareBy(key, desc));
};

/**
 * Merge server songs with local device files.
 * - Drops local files already represented in the server list.
 * - When serverHasMore is true, drops local files that sort after the last loaded server song.
 * - Interleaves the remaining local files with server songs using the same comparator.
 */
export const mergeSongs = (
  server: Track[],
  localFiles: Track[],
  key: SortKey,
  desc: boolean,
  serverHasMore: boolean,
): Track[] => {
  const serverIds = new Set(server.map((t) => t.id));
  let localOnly = localFiles.filter((t) => !serverIds.has(t.id));

  const cmp = compareBy(key, desc);

  if (serverHasMore) {
    const lastServer = server.at(-1);
    if (lastServer) {
      localOnly = localOnly.filter((t) => cmp(t, lastServer) <= 0);
    }
  }

  localOnly = sortTracks(localOnly, key, desc);

  const merged: Track[] = [];
  let si = 0;
  let li = 0;
  while (si < server.length || li < localOnly.length) {
    const s = server[si];
    const l = localOnly[li];
    if (!s) {
      merged.push(l);
      li++;
      continue;
    }
    if (!l) {
      merged.push(s);
      si++;
      continue;
    }
    if (cmp(l, s) <= 0) {
      merged.push(l);
      li++;
    } else {
      merged.push(s);
      si++;
    }
  }
  return merged;
};

const Library = () => {
  const { t } = useTranslation(['library', 'common']);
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
  const tabLabel = (tab: Tab): string => {
    switch (tab) {
      case 'Songs':
        return t('tab.songs');
      case 'Albums':
        return t('tab.albums');
      case 'Artists':
        return t('tab.artists');
      case 'Downloads':
        return t('tab.downloads');
    }
  };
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
  const guestTab = !isOffline && !user && isAccountOnly;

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
  const from = {
    kind: 'Library',
    name: isLikedView ? t('library.liked') : isMostPlayedView ? t('library.mostPlayed') : tabLabel(activeTab),
  };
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
              <Link to="/settings?section=connection" className="btn btn-out">
                <Icon name="folder" size={15} />
                <span>{t('library:action.musicFolders')}</span>
              </Link>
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
          <div className="tabs overflow-x-auto no-scrollbar flex items-center">
            {TABS.map((tab) => (
              <button
                key={tab}
                className={cn('tab flex-none', activeTab === tab && 'on')}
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
        <DownloadsView embedded />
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
              <div className="flex flex-col gap-2 animate-pulse">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="h-14 rounded-[10px] bg-s4" />
                ))}
              </div>
            ) : guestTab ? (
              <EmptyState
                icon="heart"
                title={t('library:account.livesInAccount')}
                description={t('library:account.livesInAccountDesc')}
                action={
                  <span className="flex gap-2">
                    <Link to="/signin" state={{ mode: 'signup' }} className="no-underline">
                      <Button variant="acc">{t('library:account.create')}</Button>
                    </Link>
                    <Link to="/signin" state={{ mode: 'signin' }} className="no-underline">
                      <Button variant="out">{t('library:account.signIn')}</Button>
                    </Link>
                  </span>
                }
              />
            ) : isOffline && (activeTab === 'Albums' || activeTab === 'Artists') ? (
              local.tracks.length === 0 ? (
                <EmptyState
                  icon="folder"
                  title={t('library:empty.device')}
                  description={t('library:empty.deviceDesc')}
                />
              ) : (
                <div className="flex gap-4 flex-wrap">
                  {/* eslint-disable-next-line i18next/no-literal-string -- the field to group by */}
                  {groupLocal(activeTab === 'Albums' ? 'album' : 'artist').map(([name, group], i) => (
                    <Card
                      key={name}
                      title={name}
                      subtitle={t('library:library.songs', { count: group.length })}
                      artVariant={artVariantAt(i)}
                      thumbnail={group.find((t) => t.thumbnail)?.thumbnail}
                      onPlay={() => playTrack(group[0], group, from)}
                    />
                  ))}
                </div>
              )
            ) : albumsError ? (
              <EmptyState
                icon="disc"
                title={t('library:error.couldNotLoadLibrary')}
                description={loadErrorMessage(albumsError)}
                action={
                  <Button variant="out" size="sm" icon="sync" onClick={refetchAlbums}>
                    {t('common:actions.retry')}
                  </Button>
                }
              />
            ) : activeTab === 'Albums' ? (
              <div className="flex gap-4 flex-wrap">
                {albumsLoading ? (
                  <div className="flex gap-4 animate-pulse">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <div key={i} className="acard w-[160px] h-[210px] bg-s4 rounded-md" />
                    ))}
                  </div>
                ) : (albumsData?.items || []).length === 0 ? (
                  <EmptyState
                    icon="disc"
                    title={t('library:empty.albums')}
                    description={t('library:empty.albumsDesc')}
                  />
                ) : (
                  albumsData?.items.map((album, i) => (
                    <Card
                      key={album.id}
                      title={album.title}
                      subtitle={album.artist}
                      artVariant={artVariantAt(i)}
                      thumbnail={album.thumbnail || `/api/v1/albums/${album.id}/artwork?size=140`}
                      to={`/album/${album.id}`}
                    />
                  ))
                )}
              </div>
            ) : artistsError ? (
              <EmptyState
                icon="mic"
                title={t('library:error.couldNotLoadLibrary')}
                description={loadErrorMessage(artistsError)}
                action={
                  <Button variant="out" size="sm" icon="sync" onClick={refetchArtists}>
                    {t('common:actions.retry')}
                  </Button>
                }
              />
            ) : activeTab === 'Artists' ? (
              <div className="flex gap-4 flex-wrap">
                {artistsLoading ? (
                  <div className="flex gap-4 animate-pulse">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <div key={i} className="w-[160px] h-[160px] bg-s4 rounded-full" />
                    ))}
                  </div>
                ) : (artistsData?.items || []).length === 0 ? (
                  <EmptyState
                    icon="mic"
                    title={t('library:empty.artists')}
                    description={t('library:empty.artistsDesc')}
                  />
                ) : (
                  artistsData?.items.map((artist, i) => (
                    <Link
                      key={artist.id}
                      to={`/artist/${artist.id}`}
                      className="acard w-[160px] no-underline text-inherit flex flex-col items-center text-center p-3 surf2 rounded-lg"
                    >
                      <Artwork
                        src={artist.thumbnail || `/api/v1/artists/${artist.id}/artwork?size=140`}
                        alt={artist.name}
                        variant={artVariantAt(i)}
                        size={110}
                        radius="circ"
                      />
                      <span className="text-label-l text-t1 truncate mt-2 w-full">{artist.name}</span>
                      <span className="text-label-s text-t3 truncate">
                        {artist.following
                          ? t('library:artist.following')
                          : artist.songCount
                            ? t('library:library.songsInLibrary', { count: artist.songCount })
                            : t('library:artist.fallback')}
                      </span>
                    </Link>
                  ))
                )}
              </div>
            ) : songsFailed && tracks.length === 0 ? (
              <EmptyState
                icon="wifi-off"
                title={t('library:error.couldNotLoadLibrary')}
                description={loadErrorMessage(librarySongs.error)}
                action={
                  <Button variant="out" size="sm" icon="sync" onClick={librarySongs.refetch}>
                    {t('common:actions.tryAgain')}
                  </Button>
                }
              />
            ) : tracks.length === 0 && !librarySongs.loading ? (
              <EmptyState
                icon="music"
                title={t('library:empty.songs')}
                description={
                  activeTab === 'Songs' && !isLikedView
                    ? t('library:empty.songsDesc')
                    : isLikedView
                      ? t('library:empty.liked')
                      : t('library:empty.goOnline')
                }
              />
            ) : (
              <>
                {view === 'grid' ? (
                  <div className="flex gap-4 flex-wrap">
                    {tracks.map((track, i) => (
                      <Card
                        key={track.id}
                        title={track.title}
                        subtitle={track.artist}
                        artVariant={artVariantAt(i)}
                        thumbnail={trackArtwork(track, 140)}
                        to={track.albumId ? `/album/${track.albumId}` : undefined}
                        onPlay={() => playTrack(track, tracks, from)}
                      />
                    ))}
                  </div>
                ) : (
                  <div data-virtual-rows className="flex flex-col gap-0.5 shrink-0" style={virtual.style}>
                    {tracks.slice(virtual.start, virtual.end).map((track, i) => {
                      const absoluteIndex = virtual.start + i;
                      return (
                        <SongRow
                          key={track.id}
                          track={track}
                          index={absoluteIndex + 1}
                          isActive={currentTrack?.id === track.id}
                          onClick={() => playTrack(track, tracks, from)}
                          showPlays
                          showPlaysSubtitle={isMostPlayedView}
                          selected={isSelecting ? selectedIds.has(track.id) : undefined}
                          onToggleSelect={
                            isSelecting ? (e) => handleToggleSelect(track.id, absoluteIndex, e) : undefined
                          }
                        />
                      );
                    })}
                  </div>
                )}
                {/* Load more: only for server-paged views when not filtered to device-only */}
                {(isSongsTab || isLikedView) &&
                  !isOffline &&
                  sourceFilter !== 'local' &&
                  !downloadedOnly &&
                  librarySongs.hasMore && (
                    <LoadMore
                      loading={librarySongs.loadingMore}
                      error={librarySongs.moreError}
                      onClick={librarySongs.loadMore}
                    />
                  )}
              </>
            )}
          </motion.div>
        </AnimatePresence>
      )}

      {/* Floating selection action bar */}
      <AnimatePresence>
        {isSelecting && selectedIds.size > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            transition={transition.fast}
            className="absolute bottom-[16px] left-1/2 -translate-x-1/2 z-40 bg-s1/95 backdrop-blur-md border border-ln rounded-full shadow-2xl px-[16px] py-[8px] flex items-center gap-[8px] max-w-[calc(100%-32px)] overflow-x-auto"
            role="toolbar"
            aria-label={t('library:action.selectionActions')}
          >
            <span className="text-body-s font-semibold text-t1 whitespace-nowrap pl-[8px] pr-[4px] flex-none">
              {t('library:selection.count', { count: selectedIds.size })}
            </span>
            <div className="h-[16px] w-[1px] bg-ln flex-none" />
            <Button
              variant="out"
              size="sm"
              icon="list"
              onClick={handleEnqueue}
              aria-label={t('common:actions.addToQueue')}
              data-tip={t('common:actions.addToQueue')}
              className="flex-none whitespace-nowrap px-[8px] @[720px]:px-[14px]"
            >
              <span className="hidden @[720px]:inline">{t('common:actions.addToQueue')}</span>
            </Button>
            <Button
              variant="out"
              size="sm"
              icon="plus"
              onClick={handleAddToPlaylist}
              aria-label={t('library:action.addToPlaylist')}
              data-tip={t('library:action.addToPlaylist')}
              className="flex-none whitespace-nowrap px-[8px] @[720px]:px-[14px]"
            >
              <span className="hidden @[720px]:inline">{t('library:action.addToPlaylist')}</span>
            </Button>
            {CAPS.downloads && !isOffline && (
              <Button
                variant="out"
                size="sm"
                icon="download"
                onClick={handleDownload}
                disabled={downloadable.length === 0}
                aria-label={t('common:actions.download')}
                data-tip={t('common:actions.download')}
                className="flex-none whitespace-nowrap px-[8px] @[720px]:px-[14px]"
              >
                <span className="hidden @[720px]:inline">{t('common:actions.download')}</span>
              </Button>
            )}
            <Button
              variant="out"
              size="sm"
              icon="heart"
              onClick={handleRemoveLiked}
              disabled={likedSelected.length === 0}
              aria-label={t('library:action.removeFromLiked')}
              data-tip={t('library:action.removeFromLiked')}
              className="flex-none whitespace-nowrap px-[8px] @[720px]:px-[14px]"
            >
              <span className="hidden @[720px]:inline">{t('library:action.removeFromLiked')}</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              icon="close"
              onClick={exitSelection}
              aria-label={t('common:actions.cancel')}
              data-tip={t('common:actions.cancel')}
              className="flex-none whitespace-nowrap px-[8px] @[720px]:px-[14px]"
            >
              <span className="hidden @[720px]:inline">{t('common:actions.cancel')}</span>
            </Button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
export default Library;
