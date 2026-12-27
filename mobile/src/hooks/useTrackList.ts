import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, BackHandler } from 'react-native';
import { useNetInfo } from '@react-native-community/netinfo';
import { api } from '../data/api';
import { localGroupId } from '../data/queueList';
import { useAsync, usePagedTracks, type LibrarySort } from '../data/hooks';
import { useAuthStore } from '../data/auth';
import { useModeStore } from '../store/mode';
import { useLibraryStore } from '../store/library';
import { useDownloadsStore } from '../store/downloads';
import { tracksInFolder, useLocalMusicStore } from '../store/localMusic';
import { useOfflineTracks } from '../store/streamCache';
import { usePlayerStore, type PlayingFrom } from '../store/player';
import { playShuffled } from '../lib/playShuffled';
import { showQueuedSnackbar, showSnackbar, showErrorSnackbar } from '../store/snackbar';
import { songCount } from '../lib/format';
import type { Track } from '../data/types';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n';

export type TrackListKind = 'all' | 'liked' | 'mostPlayed' | 'folder';

export interface UseTrackListOptions {
  kind: TrackListKind;
  folder?: string;
  enabled?: boolean;
}

// Where the queue came from; the catalog key lets Now Playing show it in today's language, and
// tells a reopened queue which list the rest of its songs are in (data/queueList.ts).
const fromOf = (kind: TrackListKind, folder: string | undefined): PlayingFrom => {
  switch (kind) {
    case 'all':
      return { kind: 'Library', name: i18n.t('library:tab.songs'), nameKey: 'library:tab.songs' };
    case 'liked':
      return { kind: 'Library', name: i18n.t('library:library.liked'), nameKey: 'library:library.liked' };
    case 'mostPlayed':
      return { kind: 'Library', name: i18n.t('library:library.mostPlayed'), nameKey: 'library:library.mostPlayed' };
    default:
      return folder
        ? { kind: 'Folder', name: folder, id: localGroupId('folder', folder) }
        : { kind: 'Folder', name: i18n.t('library:folder.colFolder'), nameKey: 'library:folder.colFolder' };
  }
};

export const useTrackList = ({ kind, folder, enabled = true }: UseTrackListOptions) => {
  const { t } = useTranslation(['library', 'common']);
  const mode = useModeStore((state) => state.mode);
  const net = useNetInfo();
  // Online means Online Mode *and* a network, as on Playlists and Search: with either one down
  // the lists show what this phone has. Songs and Liked used to keep the server's cached list
  // (songs that couldn't play) while the playlists beside them said "No songs on this phone".
  const online = mode === 'online' && !!net.isConnected && net.isInternetReachable !== false;
  const userId = useAuthStore((state) => state.user?.id);
  const playTrack = usePlayerStore((state) => state.playTrack);
  const favouriteIds = useLibraryStore((state) => state.favouriteIds);
  const downloads = useDownloadsStore((state) => state.items);
  const phoneSongs = useLocalMusicStore((state) => state.songs);
  const isDownloaded = useCallback((id: string) => downloads[id]?.status === 'done', [downloads]);

  const [sort, setSort] = useState<LibrarySort>('addedAt');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [onPhoneOnly, setOnPhoneOnly] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [playlistPickerOpen, setPlaylistPickerOpen] = useState(false);

  // Reset selection on tab/kind change
  useEffect(() => {
    setSelectionMode(false);
    setSelectedIds({});
  }, [kind]);

  // Back button exits selection mode
  useEffect(() => {
    if (!selectionMode) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setSelectionMode(false);
      setSelectedIds({});
      return true;
    });
    return () => sub.remove();
  }, [selectionMode]);

  // Paged query for 'all' (Songs tab) or 'liked'
  const pagedQuery = usePagedTracks(kind === 'liked' ? 'liked' : 'all', sort, [userId], {
    enabled: online && !!userId && kind !== 'mostPlayed' && kind !== 'folder' && !folder && enabled,
    refetchOnFocus: true,
  });

  // Async query for 'mostPlayed'
  const mostPlayed = useAsync(() => api.mostPlayed(50), [userId], {
    enabled: online && !!userId && kind === 'mostPlayed' && enabled,
    refetchOnFocus: true,
  });

  // Seed favouriteIds for tracks returned by liked query while tracking locally unliked IDs
  const unlikedRef = useRef<Set<string>>(new Set());
  const prevFavRef = useRef(favouriteIds);
  useEffect(() => {
    const prev = prevFavRef.current;
    for (const id of Object.keys(prev)) {
      if (!favouriteIds[id]) unlikedRef.current.add(id);
    }
    for (const id of Object.keys(favouriteIds)) {
      unlikedRef.current.delete(id);
    }
    prevFavRef.current = favouriteIds;
  }, [favouriteIds]);

  useEffect(() => {
    if (kind === 'liked' && pagedQuery?.items && pagedQuery.items.length > 0) {
      useLibraryStore.setState((state) => {
        let changed = false;
        const next = { ...state.favouriteIds };
        for (const t of pagedQuery.items) {
          if (!next[t.id] && !unlikedRef.current.has(t.id)) {
            next[t.id] = true;
            changed = true;
          }
        }
        return changed ? { favouriteIds: next } : state;
      });
    }
  }, [kind, pagedQuery?.items]);

  // Offline: the phone's songs and the streamed ones it saved whole.
  const phoneTracks = useOfflineTracks();

  const serverTracks: Track[] = useMemo(() => {
    if (kind === 'mostPlayed') {
      return (mostPlayed.data?.items ?? []).filter((t) => t.source === 'server');
    }
    const raw = (pagedQuery?.items ?? []).filter((t) => t.source === 'server');
    if (kind === 'liked') {
      return raw.filter((t) => !!favouriteIds[t.id]);
    }
    return raw;
  }, [kind, pagedQuery?.items, mostPlayed.data, favouriteIds]);

  const displayTracks: Track[] = useMemo(() => {
    if (kind === 'folder' || folder) {
      return folder ? tracksInFolder(folder, phoneSongs, downloads) : [];
    }
    if (!online) {
      if (kind === 'all') return phoneTracks;
      if (kind === 'liked') return phoneTracks.filter((t) => favouriteIds[t.id]);
      return serverTracks.filter((t) => isDownloaded(t.id));
    }
    return onPhoneOnly ? serverTracks.filter((t) => isDownloaded(t.id)) : serverTracks;
  }, [online, kind, folder, phoneSongs, downloads, phoneTracks, favouriteIds, serverTracks, onPhoneOnly, isDownloaded]);

  const from = fromOf(kind, folder);

  const emptyText =
    kind === 'folder'
      ? t('trackList.emptyFolder')
      : !online
        ? kind === 'all'
          ? t('trackList.emptyOfflineAll')
          : kind === 'liked'
            ? t('trackList.emptyOfflineLiked')
            : t('trackList.emptyOfflineMostPlayed')
        : kind === 'liked'
          ? t('trackList.emptyLiked')
          : kind === 'mostPlayed'
            ? t('trackList.emptyMostPlayed')
            : t('trackList.emptyFavourites');

  const onPlayAll = async () => {
    let tracks = displayTracks;
    if (online && pagedQuery?.hasMore) {
      let all = await pagedQuery.loadAll();
      if (kind === 'liked') {
        all = all.filter((t) => !!favouriteIds[t.id]);
      }
      tracks = onPhoneOnly ? all.filter((t) => isDownloaded(t.id)) : all;
    }
    if (tracks.length > 0) playTrack(tracks[0], tracks, from);
  };

  const onShuffle = async () => {
    let tracks = displayTracks;
    if (online && pagedQuery?.hasMore) {
      let all = await pagedQuery.loadAll();
      if (kind === 'liked') {
        all = all.filter((t) => !!favouriteIds[t.id]);
      }
      tracks = onPhoneOnly ? all.filter((t) => isDownloaded(t.id)) : all;
    }
    playShuffled(tracks, from);
  };

  const countText = (() => {
    if (online && !onPhoneOnly && (kind === 'all' || kind === 'liked')) {
      if (pagedQuery?.total != null && pagedQuery.items.length === displayTracks.length) {
        return songCount(pagedQuery.total);
      }
    }
    return songCount(displayTracks.length);
  })();

  const selectedList = useMemo(() => displayTracks.filter((t) => !!selectedIds[t.id]), [displayTracks, selectedIds]);
  const selectedCount = selectedList.length;

  const toggleSelectTrack = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = { ...prev };
      if (next[id]) delete next[id];
      else next[id] = true;
      return next;
    });
  }, []);

  const onSelectAll = useCallback(() => {
    const allSelected = displayTracks.length > 0 && displayTracks.every((t) => !!selectedIds[t.id]);
    if (allSelected) {
      setSelectedIds({});
    } else {
      const next: Record<string, boolean> = {};
      for (const t of displayTracks) next[t.id] = true;
      setSelectedIds(next);
    }
  }, [displayTracks, selectedIds]);

  const onCancelSelection = useCallback(() => {
    setSelectionMode(false);
    setSelectedIds({});
  }, []);

  const onAddToQueue = () => {
    if (selectedList.length === 0) return;
    showQueuedSnackbar(selectedList, usePlayerStore.getState().addToQueue(selectedList));
    onCancelSelection();
  };

  const onAddToPlaylist = () => {
    if (selectedList.length === 0) return;
    setPlaylistPickerOpen(true);
  };

  const onDownloadSelected = () => {
    if (selectedList.length === 0) return;
    const remoteTracks = selectedList.filter((t) => t.source === 'server');
    const needed = remoteTracks.filter((t) => {
      const d = downloads[t.id];
      return !d || d.status !== 'done' || d.missing;
    });

    if (needed.length === 0) {
      showSnackbar({
        title: t('trackList.alreadyDownloaded'),
        subtitle: t('trackList.alreadyDownloadedDesc'),
        icon: 'download',
      });
      onCancelSelection();
      return;
    }

    useDownloadsStore.getState().enqueue(needed);
    const locationLabel = useDownloadsStore.getState().location.label || t('trackList.yourMusicFolder');
    showSnackbar({
      title: t('toast.addedToDownloads'),
      subtitle: t('trackList.willBeSaved', { count: needed.length, location: locationLabel }),
      icon: 'download',
    });
    onCancelSelection();
  };

  const onRemoveFromLiked = () => {
    const likedSelected = selectedList.filter((t) => !!favouriteIds[t.id]);
    if (likedSelected.length === 0) return;

    const doRemove = async () => {
      try {
        await useLibraryStore.getState().removeFavourites(likedSelected.map((t) => t.id));
        onCancelSelection();
        showSnackbar({
          title: t('toast.removedFromFavourites', { count: likedSelected.length }),
          icon: 'heart',
        });
      } catch (e) {
        showErrorSnackbar(e, () => void doRemove(), t('trackList.couldNotRemoveFavourites'));
      }
    };

    if (likedSelected.length === 1) {
      doRemove();
    } else {
      Alert.alert(
        t('trackList.removeFromFavourites', { count: likedSelected.length }),
        t('trackList.unlikedEverywhere'),
        [
          { text: t('common:actions.cancel'), style: 'cancel' },
          {
            text: t('common:actions.remove'),
            style: 'destructive',
            onPress: doRemove,
          },
        ],
        { cancelable: true },
      );
    }
  };

  const trackLoading =
    kind === 'mostPlayed'
      ? online && mostPlayed.loading && !mostPlayed.data
      : online && (pagedQuery?.loading ?? false) && !pagedQuery?.items.length;
  const trackError =
    kind === 'mostPlayed' ? (online ? mostPlayed.error : null) : online ? (pagedQuery?.error ?? null) : null;
  const trackRefetch = kind === 'mostPlayed' ? mostPlayed.refetch : pagedQuery?.refetch;
  const refreshing = (kind === 'mostPlayed' ? mostPlayed.refetching : (pagedQuery?.refetching ?? false)) && online;
  const onRefresh = useCallback(() => {
    if (!online) return;
    trackRefetch?.();
  }, [online, trackRefetch]);

  return {
    kind,
    online,
    sort,
    setSort,
    sortOpen,
    setSortOpen,
    viewMode,
    setViewMode,
    onPhoneOnly,
    setOnPhoneOnly,
    selectionMode,
    setSelectionMode,
    selectedIds,
    selectedCount,
    selectedList,
    toggleSelectTrack,
    onSelectAll,
    onCancelSelection,
    playlistPickerOpen,
    setPlaylistPickerOpen,
    displayTracks,
    from,
    countText,
    emptyText,
    onPlayAll,
    onShuffle,
    onAddToQueue,
    onAddToPlaylist,
    onDownloadSelected,
    onRemoveFromLiked,
    trackLoading,
    trackError,
    trackRefetch,
    refreshing,
    onRefresh,
    pagedQuery,
    favouriteIds,
  };
};

export type TrackListState = ReturnType<typeof useTrackList>;
