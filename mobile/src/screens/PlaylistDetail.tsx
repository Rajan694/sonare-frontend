import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, View, FlatList, RefreshControl } from 'react-native';
import Animated from 'react-native-reanimated';
import { Text } from '../components/ui/Text';
import { Pressable } from '../components/ui/Pressable';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useNetInfo } from '@react-native-community/netinfo';
import { Screen } from '../components/layout/Screen';
import { Header } from '../components/layout/Header';
import { IconButton } from '../components/ui/IconButton';
import { Button } from '../components/ui/Button';
import { SongRow } from '../components/music/SongRow';
import { DownloadAllButton } from '../components/music/DownloadAllButton';
import { Badge } from '../components/ui/Badge';
import { Sheet } from '../components/ui/Sheet';
import { Field } from '../components/ui/Field';
import { Artwork } from '../components/music/Artwork';
import { Ambient } from '../components/music/Ambient';
import { StateView, DetailHeaderSkeleton } from '../components/ui/StateView';
import { LoadMore } from '../components/ui/LoadMore';
import { usePlayerStore } from '../store/player';
import { useLibraryStore } from '../store/library';
import { useModeStore } from '../store/mode';
import { useOfflineTracks } from '../store/streamCache';
import { playablePlaylistTracks, useOfflinePlaylistsStore } from '../store/offlinePlaylists';
import { playlistMeta } from '../../../shared/catalog/meta';
import { api, isOwnPlaylist } from '../data/api';
import { artworkUrl } from '../data/config';
import { useAsync } from '../data/hooks';
import { usePagedList } from '../hooks/usePagedList';
import { useSavedAlbum } from '../data/savedAlbums';
import { roughDuration, songCount } from '../lib/format';
import { playShuffled } from '../lib/playShuffled';
import { confirmDeletePlaylist } from '../lib/confirmDeletePlaylist';
import { DragHandle } from '../components/music/DragHandle';
import { useRowDrag } from '../hooks/useRowDrag';
import { requireAccount } from '../data/accountGate';
import { useCollectionMenuStore, queueCollection } from '../store/collectionMenu';
import type { Track } from '../data/types';
import Icon from '../components/ui/Icon';
import { listMs } from '../../../shared/player/queueTime';
import { useBottomOverlayHeight } from '../hooks/useBottomOverlayHeight';
import { showErrorSnackbar, showSnackbar } from '../store/snackbar';
import { useTranslation } from 'react-i18next';
import { errorText } from '../i18n';
import { useThemeColors, useHardShadows } from '../theme';

export const PlaylistDetailScreen = () => {
  const { t } = useTranslation(['library', 'common']);
  const navigation = useNavigation<any>();
  const { id } = useRoute<any>().params as { id: string };
  const own = isOwnPlaylist(id);
  // Online means Online Mode *and* a network: either one being down shows what this phone saved.
  const net = useNetInfo();
  const modeOnline = useModeStore((state) => state.mode) === 'online';
  const online = modeOnline && !!net.isConnected && net.isInternetReachable !== false;
  // An own playlist still works offline, from the copy this phone saved.
  const offlineOwn = own && !online;
  const playTrack = usePlayerStore((state) => state.playTrack);
  const currentTrack = usePlayerStore((state) => state.currentTrack);
  const isPlaying = usePlayerStore((state) => state.isPlaying);
  const setIsPlaying = usePlayerStore((state) => state.setIsPlaying);
  const toggleShuffle = usePlayerStore((state) => state.toggleShuffle);
  const shuffle = usePlayerStore((state) => state.shuffle);
  const [menuOpen, setMenuOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);
  // Offline, an own playlist is what this phone saved the last time it was online.
  const savedPlaylists = useOfflinePlaylistsStore((state) => state.playlists);
  const savedTracks = useOfflinePlaylistsStore((state) => state.tracks);
  const phoneTracks = useOfflineTracks();
  const offline = useMemo(
    () => playablePlaylistTracks(offlineOwn ? (savedTracks[id] ?? []) : [], phoneTracks),
    [offlineOwn, savedTracks, id, phoneTracks],
  );
  // "2 songs need the internet", but "1 song needs the internet".
  const needsInternet = t('playlist.needsInternet', { count: offline.hidden });

  const playlist = useAsync(() => api.myPlaylist(id), [id], { enabled: own && online, refetchOnFocus: true });
  const publicPlaylist = useAsync(() => api.playlist(id), [id], { enabled: !own });
  const info =
    playlist.data ?? publicPlaylist.data ?? (offlineOwn ? savedPlaylists.find((p) => p.id === id) : undefined);
  // YouTube playlists are saved to the library the same way albums are.
  const { isSaved, toggle: toggleSaved } = useSavedAlbum(
    id,
    t('account.savePlaylists'),
    info && !own ? playlistMeta(info) : undefined,
  );
  const bottom = useBottomOverlayHeight();
  const from = info ? { kind: 'Playlist', name: info.name, id } : undefined;
  const tracksQuery = useAsync(() => api.myPlaylistTracks(id), [id], { enabled: own && online, refetchOnFocus: true });
  const pagedTracks = usePagedList<Track>((cursor) => api.playlistTracks(id, cursor), [id], { enabled: !own });
  const playlistItems = tracksQuery.data?.items;
  const refreshing =
    online && (playlist.refetching || publicPlaylist.refetching || tracksQuery.refetching || pagedTracks.refetching);
  const onRefresh = () => {
    if (!online) return;
    if (own) {
      playlist.refetch();
      tracksQuery.refetch();
    } else {
      publicPlaylist.refetch();
      pagedTracks.refetch();
    }
  };
  // An own playlist is edited on the phone first (remove / reorder), seeded from the query.
  const [entries, setEntries] = useState<Track[]>([]);
  useEffect(() => {
    if (playlistItems) setEntries(playlistItems);
  }, [playlistItems]);
  // The songs just loaded are kept for Offline Mode.
  useEffect(() => {
    if (own && online && playlistItems) useOfflinePlaylistsStore.getState().rememberTracks(id, playlistItems);
  }, [own, online, id, playlistItems]);
  // A drag on a row turns the list's own scrolling off, so the drag can't scroll it.
  const [dragging, setDragging] = useState(false);
  const allTracks = own ? (offlineOwn ? offline.playable : entries) : pagedTracks.items;
  // Offline the phone's own copies play; a stream needs the server.
  const tracks = offlineOwn ? allTracks : allTracks.filter((track) => track.source === 'server');

  const colors = useThemeColors();
  const hard = useHardShadows();

  // The same "3 h 9 min" as the queue and the desktop app.
  const totalDurationMs = listMs(tracks);

  /** Refreshes the Playlists tab list after an edit here; a failure is said with a Retry. */
  const reloadLists = () =>
    useLibraryStore
      .getState()
      .reloadPlaylists()
      .catch((e) => showErrorSnackbar(e, reloadLists, t('error.couldNotLoadPlaylists')));

  /** Drops the row straight away; Undo re-adds it at its old index. A failure puts it back. */
  const removeAt = async (index: number) => {
    const track = entries[index];
    if (!track) return;
    const previous = entries;
    const remaining = entries.filter((_, i) => i !== index);
    setEntries(remaining);
    try {
      await api.removeFromPlaylist(id, { entryId: track.entryId, index });
      playlist.refetch();
      reloadLists();
      showSnackbar({
        title: t('toast.removedFromPlaylist'),
        subtitle: track.title,
        icon: 'trash',
        action: {
          label: t('common:actions.undo'),
          onPress: () => void undoRemove(track, index, remaining),
        },
      });
    } catch (e: unknown) {
      setEntries(previous);
      showErrorSnackbar(e, () => void removeAt(index), t('playlist.couldNotRemoveSong'));
    }
  };

  /** Re-adds a just-removed song at its old index. The server appends (addToPlaylist has no
   * position) and hands the row a fresh entryId, so the new row — the last match for this song —
   * is moved back to where it was. The list keeps showing the song in place throughout. */
  const undoRemove = async (track: Track, index: number, without: Track[]) => {
    const at = Math.min(index, without.length);
    const next = [...without];
    next.splice(at, 0, track);
    setEntries(next);
    try {
      await api.addToPlaylist(id, [track]);
      const { items } = await api.myPlaylistTracks(id);
      let last = -1;
      for (let i = items.length - 1; i >= 0; i--) {
        if (items[i].id === track.id) {
          last = i;
          break;
        }
      }
      const entryId = last >= 0 ? items[last].entryId : undefined;
      if (entryId && last !== at) await api.reorderPlaylist(id, { entryId, to: at });
      // The restored row needs its new entryId for a later remove or move.
      if (entryId) setEntries(next.map((row, i) => (i === at ? { ...row, entryId } : row)));
      tracksQuery.refetch();
      reloadLists();
    } catch (e: unknown) {
      setEntries(without);
      showErrorSnackbar(e, () => void undoRemove(track, index, without), t('playlist.couldNotAdd'));
    }
  };

  /** Moves the row at `index` by `by` places: shown at once, then saved; a failure restores it. */
  const moveEntry = (index: number, by: number) => {
    const track = entries[index];
    const to = Math.max(0, Math.min(entries.length - 1, index + by));
    if (!track || !track.entryId || to === index) return;
    const previous = entries;
    const next = [...entries];
    const [moved] = next.splice(index, 1);
    next.splice(to, 0, moved);
    setEntries(next);
    api.reorderPlaylist(id, { entryId: track.entryId, to }).catch((e: unknown) => {
      setEntries(previous);
      showErrorSnackbar(e, () => moveEntry(index, by), t('playlist.couldNotMoveSong'));
    });
  };

  // Only leaves the screen once the playlist is really gone; a failure is reported instead.
  const deletePlaylist = async () => {
    setMenuOpen(false);
    if (await confirmDeletePlaylist({ id, name: info?.name })) navigation.goBack();
  };

  const startRename = () => {
    setMenuOpen(false);
    setName(info?.name ?? '');
    setDescription(info?.description ?? '');
    setRenameError(null);
    setRenameOpen(true);
  };

  // Saves the new name (and description, empty clears it) and refreshes the screen and the list.
  const saveRename = async () => {
    const trimmedName = name.trim();
    if (!trimmedName || saving) return;
    setSaving(true);
    setRenameError(null);
    try {
      await api.updatePlaylist(id, { name: trimmedName, description: description.trim() });
      setRenameOpen(false);
      playlist.refetch();
      reloadLists();
      showSnackbar({ title: t('playlist.renamed'), subtitle: trimmedName, icon: 'check' });
    } catch (e: unknown) {
      setRenameError(errorText(e, t('playlist.couldNotRenameShort')));
    } finally {
      setSaving(false);
    }
  };

  // Opens search in "add to this playlist" mode; the songs are added from there.
  const addSongs = () =>
    navigation.navigate('Search', { screen: 'SearchRoot', params: { addTo: id, addToName: info?.name } });

  const playAll = () => {
    if (!tracks.length) return;
    if (shuffle) toggleShuffle();
    playTrack(tracks[0], tracks, from);
  };

  const isCurrentPlaylistPlaying = isPlaying && currentTrack && tracks.some((track) => track.id === currentTrack.id);

  return (
    <Screen scrollable={false}>
      <Ambient
        uri={
          artworkUrl(info, 64) ??
          (tracks.length ? artworkUrl({ thumbnail: `/api/v1/playlists/${id}/artwork` }, 64) : undefined)
        }
      />
      <Header
        title={<Text className="text-ll font-medium text-t2">{t('playlist.fallback')}</Text>}
        left={
          <IconButton
            icon={<Icon name="back" size={20} color={colors.t1} />}
            onPress={() => navigation.goBack()}
            accessibilityLabel={t('common:actions.goBack')}
          />
        }
        right={
          <View className="flex-row items-center gap-2">
            {own && online && (
              <Button
                variant="outline"
                size="sm"
                icon={<Icon name="plus" size={16} color={colors.t1} />}
                onPress={addSongs}
                accessibilityLabel={t('playlist.addSongs')}
              >
                {t('playlist.addSongs')}
              </Button>
            )}
            {own && online && (
              <IconButton
                icon={<Icon name="more" size={20} color={colors.t1} />}
                onPress={() => setMenuOpen(true)}
                accessibilityLabel={t('playlist.options')}
              />
            )}
          </View>
        }
      />

      <FlatList
        data={tracks}
        scrollEnabled={!dragging}
        refreshControl={
          online ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.acc}
              colors={[colors.acc]}
            />
          ) : undefined
        }
        keyExtractor={(item, index) => item.entryId ?? `${item.id}:${index}`}
        ListHeaderComponent={
          !info && (playlist.loading || publicPlaylist.loading) ? (
            <DetailHeaderSkeleton label={t('common:status.loading')} />
          ) : (
            <View>
              <View className="flex-row items-start px-5 pt-2 pb-4 gap-4">
                <Artwork
                  uri={
                    artworkUrl(info, 300) ??
                    (tracks.length ? artworkUrl({ thumbnail: `/api/v1/playlists/${id}/artwork` }, 300) : undefined)
                  }
                  size={132}
                  rings
                  className="rounded-lg shadow-e4 flex-none"
                />
                <View className="flex-1 justify-center gap-1.5 min-w-0">
                  <Text className="text-h1 font-semibold text-t1 truncate" numberOfLines={2}>
                    {info?.name ?? ' '}
                  </Text>
                  <Text className="text-t2 text-bs">
                    {/* Offline, the songs that play here, as the duration is theirs too. */}
                    {songCount(offlineOwn ? tracks.length : (info?.trackCount ?? tracks.length))}
                    {totalDurationMs > 0 ? ` · ${roughDuration(totalDurationMs)}` : ''}
                  </Text>
                  <Text className="text-t3 text-bs">
                    {own ? t('playlist.madeByYou') : t('playlist.onlinePlaylist')}
                  </Text>
                  <View className="flex-row items-center gap-1.5 flex-wrap mt-0.5">
                    {info?.kind === 'synced' && (
                      <Badge
                        label={t('playlist.badgeSynced')}
                        variant="download"
                        icon={<Icon name="refresh" size={10} color={colors.blue} />}
                      />
                    )}
                    {own && info?.downloadedCount ? (
                      <Badge
                        label={t('playlist.onThisDevice')}
                        variant="local"
                        icon={<Icon name="smartphone" size={10} color={colors.goldtx} />}
                      />
                    ) : null}
                    {!own && (
                      <Badge
                        label={t('common:mode.online')}
                        variant="cloud"
                        icon={<Icon name="cloud" size={10} color={colors.acc} />}
                      />
                    )}
                  </View>
                </View>
              </View>

              {/* Actions row */}
              <View className="flex-row items-center justify-between px-5 pt-2 pb-3">
                <View className="flex-row items-center gap-1">
                  {!own && (
                    <IconButton
                      icon={
                        <Icon
                          name={isSaved ? 'heart-filled' : 'heart'}
                          size={20}
                          color={isSaved ? colors.acc : colors.t2}
                        />
                      }
                      size={44}
                      onPress={toggleSaved}
                      accessibilityLabel={t('playlist.favourite')}
                    />
                  )}
                  <IconButton
                    icon={<Icon name="playlist" size={20} color={colors.t2} />}
                    size={44}
                    onPress={async () => {
                      if (tracks.length > 0 && info) {
                        await queueCollection({ kind: 'playlist', item: info }, tracks, !own && pagedTracks.hasMore);
                      }
                    }}
                    accessibilityLabel={t('action.addToQueue')}
                  />
                  <IconButton
                    icon={<Icon name="plus" size={20} color={colors.t2} />}
                    size={44}
                    disabled={!tracks.length}
                    onPress={() => {
                      if (info && tracks.length > 0) {
                        requireAccount(t('account.createPlaylists'), () => {
                          const hasRemainingPages = !own && pagedTracks.hasMore;
                          useCollectionMenuStore.getState().open(
                            { kind: 'playlist', item: info },
                            {
                              view: 'playlists',
                              tracks: hasRemainingPages ? undefined : tracks,
                            },
                          );
                        });
                      }
                    }}
                    accessibilityLabel={t('row.addToPlaylistTip')}
                  />
                  <DownloadAllButton tracks={tracks} />
                </View>
                <View className="flex-row items-center gap-3">
                  <IconButton
                    icon={<Icon name="shuffle" size={20} color={shuffle ? colors.acc : colors.t1} />}
                    size={44}
                    variant="bordered"
                    onPress={() => playShuffled(tracks, from)}
                    disabled={!tracks.length}
                    accessibilityLabel={t('action.shuffle')}
                  />
                  <Pressable
                    onPress={() => {
                      if (isCurrentPlaylistPlaying) {
                        setIsPlaying(false);
                      } else {
                        playAll();
                      }
                    }}
                    disabled={!tracks.length}
                    accessibilityRole="button"
                    accessibilityLabel={t('playlist.play')}
                    className="w-14 h-14 rounded-full items-center justify-center bg-acc border-btn border-ln shadow-glow-acc"
                    style={hard.play}
                  >
                    <Icon name={isCurrentPlaylistPlaying ? 'pause' : 'play'} size={24} color={colors.accink} />
                  </Pressable>
                </View>
              </View>

              {/* With nothing playable, the empty state already says it. */}
              {offlineOwn && offline.playable.length > 0 && offline.hidden > 0 && (
                <Text className="text-t3 text-bs px-5 pb-3">{needsInternet}</Text>
              )}
            </View>
          )
        }
        renderItem={({ item, index }) =>
          own && !offlineOwn ? (
            <OwnRow
              track={item}
              index={index}
              isActive={currentTrack?.id === item.id}
              onPress={() => playTrack(item, tracks, from)}
              onRemove={() => removeAt(allTracks.indexOf(item))}
              onMove={(by) => moveEntry(allTracks.indexOf(item), by)}
              onDraggingChange={setDragging}
            />
          ) : (
            <SongRow
              track={item}
              onPress={() => playTrack(item, tracks, from)}
              isActive={currentTrack?.id === item.id}
              index={index}
              showIndex
            />
          )
        }
        ListEmptyComponent={
          <StateView
            // Own playlists come whole from one call; a YouTube playlist arrives page by page.
            loading={own ? tracksQuery.loading && !tracksQuery.data : pagedTracks.loading}
            variant="rows"
            error={own ? tracksQuery.error : pagedTracks.error}
            onRetry={own ? tracksQuery.refetch : pagedTracks.refetch}
            empty={own ? (offlineOwn ? t('playlist.onPhoneDesc') : t('playlist.emptyOwn')) : t('playlist.noPlayable')}
            emptyIcon="playlist"
            emptyAction={own && !offlineOwn ? { label: t('playlist.addSongs'), onPress: addSongs } : undefined}
          />
        }
        onEndReached={() => {
          if (!own && pagedTracks.hasMore && !pagedTracks.loadingMore && !pagedTracks.loadMoreError)
            pagedTracks.loadMore();
        }}
        onEndReachedThreshold={0.3}
        ListFooterComponent={
          !own && pagedTracks.loadingMore ? (
            <View className="py-4" accessibilityLabel={t('common:status.loading')}>
              <ActivityIndicator color={colors.acc} size="small" />
            </View>
          ) : !own && pagedTracks.loadMoreError ? (
            <LoadMore loading={false} failed onPress={pagedTracks.loadMore} />
          ) : undefined
        }
        contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: bottom }}
      />

      <Sheet visible={menuOpen} onClose={() => setMenuOpen(false)}>
        <View className="px-6 pb-6 gap-2">
          <Text className="text-t1 text-h2 font-medium" numberOfLines={1}>
            {info?.name ?? t('playlist.fallback')}
          </Text>
          <Button
            variant="ghost"
            className="justify-start px-2 py-3"
            onPress={startRename}
            accessibilityLabel={t('playlist.renameTitle')}
          >
            <Text className="text-t1 text-tm">{t('common:actions.rename')}</Text>
          </Button>
          <Button
            variant="ghost"
            className="justify-start px-2 py-3"
            onPress={deletePlaylist}
            accessibilityLabel={t('menu.deletePlaylist')}
          >
            <Text className="text-red text-tm">{t('menu.deletePlaylist')}</Text>
          </Button>
        </View>
      </Sheet>

      <Sheet visible={renameOpen} onClose={() => setRenameOpen(false)}>
        <View className="px-6 pb-6 gap-4">
          <Text className="text-t1 text-h2 font-medium">{t('playlist.renameTitle')}</Text>
          <Field
            placeholder={t('playlist.nameField')}
            value={name}
            onChangeText={setName}
            maxLength={100}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={() => saveRename()}
            accessibilityLabel={t('playlist.nameField')}
          />
          <Field
            placeholder={t('playlist.descriptionPlaceholder')}
            value={description}
            onChangeText={setDescription}
            maxLength={500}
            returnKeyType="done"
            onSubmitEditing={() => saveRename()}
            accessibilityLabel={t('playlist.descriptionLabel')}
          />
          {renameError && <Text className="text-red text-bs">{renameError}</Text>}
          <Button variant="accent" onPress={() => saveRename()} disabled={saving || !name.trim()}>
            {saving ? t('playlist.saving') : t('action.save')}
          </Button>
        </View>
      </Sheet>
    </Screen>
  );
};

const ROW_HEIGHT = 60;

/** One own-playlist row: the song, its drag handle, and the reorder animation. */
const OwnRow = ({
  track,
  index,
  isActive,
  onPress,
  onRemove,
  onMove,
  onDraggingChange,
}: {
  track: Track;
  index: number;
  isActive: boolean;
  onPress: () => void;
  onRemove: () => void;
  onMove: (by: number) => void;
  onDraggingChange: (dragging: boolean) => void;
}) => {
  const { t } = useTranslation('library');
  const { gesture, style, dragging } = useRowDrag(ROW_HEIGHT, onMove);
  // The list turns its scrolling off while a row is being dragged.
  useEffect(() => onDraggingChange(dragging), [dragging, onDraggingChange]);

  return (
    <Animated.View style={[style, dragging && { zIndex: 10 }]}>
      <SongRow
        track={track}
        onPress={onPress}
        isActive={isActive}
        index={index}
        showIndex
        extraAction={{ label: t('playlist.removeFromPlaylist'), onPress: onRemove }}
        trailing={
          <DragHandle
            gesture={gesture}
            accessibilityLabel={t('playlist.reorderTrack', { title: track.title })}
            onMove={onMove}
          />
        }
      />
    </Animated.View>
  );
};
