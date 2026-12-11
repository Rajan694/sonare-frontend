import React from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View, useWindowDimensions } from 'react-native';
import { useGrid } from '../../hooks/useGrid';
import { useBottomOverlayHeight } from '../../hooks/useBottomOverlayHeight';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../ui/Text';
import { Pressable } from '../ui/Pressable';
import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';
import Icon from '../ui/Icon';
import { Artwork } from './Artwork';
import { SongRow } from './SongRow';
import { OptionSheet } from '../ui/OptionSheet';
import { Sheet } from '../ui/Sheet';
import { PlaylistPicker } from './TrackMenuHost';
import { StateView } from '../ui/StateView';
import { artworkUrl } from '../../data/config';
import { usePlayerStore } from '../../store/player';
import { cn } from '../../lib/cn';
import type { TrackListState } from '../../hooks/useTrackList';
import type { LibrarySort } from '../../data/hooks';
import { useTranslation } from 'react-i18next';
import { toggle as toggleHaptic } from '../../lib/haptics';
import Animated, { FadeIn, FadeInDown, FadeOutDown, ReduceMotion, useReducedMotion } from 'react-native-reanimated';
import i18n from '../../i18n';
import { useTheme, useThemeColors } from '../../theme';
import { GlassBlur, GLASS_BAR_TINT } from '../../theme/GlassBlur';

export const SORTS: { value: LibrarySort; readonly label: string }[] = [
  {
    value: 'addedAt',
    get label() {
      return i18n.t('library:sort.recentlyAdded');
    },
  },
  {
    value: 'title',
    get label() {
      return i18n.t('library:sort.title');
    },
  },
  {
    value: 'artist',
    get label() {
      return i18n.t('library:sort.artist');
    },
  },
  {
    value: 'album',
    get label() {
      return i18n.t('library:sort.album');
    },
  },
  {
    value: 'durationMs',
    get label() {
      return i18n.t('library:sort.duration');
    },
  },
  {
    value: 'playCount',
    get label() {
      return i18n.t('library:sort.mostPlayed');
    },
  },
];

const TAB_BAR_HEIGHT = 64;
const MINI_PLAYER_HEIGHT = 64;
const SELECTION_BAR_HEIGHT = 56;

interface TrackListViewProps {
  state: TrackListState;
}

export const TrackListView = ({ state }: TrackListViewProps) => {
  const { t } = useTranslation(['library', 'player', 'common']);
  const colors = useThemeColors();
  const glass = useTheme().id === 'glass';
  const grid = useGrid(150, 12);
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const insets = useSafeAreaInsets();
  const playTrack = usePlayerStore((s) => s.playTrack);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const reduceMotion = useReducedMotion();

  // Sideways there is little height: the toolbar scrolls away with the songs instead of staying put.
  const toolbar = (
    <>
      {/* Sort chip and view toggle controls */}
      <View className="flex-row items-center justify-between px-5 py-3">
        {state.kind !== 'mostPlayed' ? (
          <Pressable
            onPress={() => state.setSortOpen(true)}
            className="flex-row items-center gap-1.5 h-[30px] px-3 rounded-full bg-s2 border border-ln2"
            hitSlop={{ top: 9, bottom: 9, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel={t('sort.sortAria', { label: SORTS.find((o) => o.value === state.sort)?.label })}
          >
            <Icon name="sort" size={13} color={colors.t2} />
            <Text className="text-bs font-medium text-t1">{SORTS.find((o) => o.value === state.sort)?.label}</Text>
            <Icon name="chevron-down" size={13} color={colors.t2} />
          </Pressable>
        ) : (
          <Text className="text-bs text-t3">{t('trackList.topTracksYear')}</Text>
        )}
        <View className="flex-row items-center gap-1">
          <IconButton
            icon={<Icon name="check" size={16} color={state.selectionMode ? colors.acc : colors.t2} />}
            size={32}
            variant={state.selectionMode ? 'active' : 'default'}
            onPress={() => {
              if (state.selectionMode) {
                state.onCancelSelection();
              } else {
                toggleHaptic();
                state.setSelectionMode(true);
              }
            }}
            accessibilityLabel={t('action.select')}
          />
          {state.online && (
            <IconButton
              icon={<Icon name="filter" size={16} color={state.onPhoneOnly ? colors.goldtx : colors.t2} />}
              size={32}
              variant={state.onPhoneOnly ? 'active' : 'default'}
              onPress={() => state.setOnPhoneOnly((v) => !v)}
              accessibilityLabel={state.onPhoneOnly ? t('trackList.showAll') : t('trackList.showOnPhone')}
            />
          )}
          <IconButton
            icon={<Icon name="list" size={16} color={state.viewMode === 'list' ? colors.acc : colors.t2} />}
            size={32}
            variant={state.viewMode === 'list' ? 'active' : 'default'}
            onPress={() => state.setViewMode('list')}
            accessibilityLabel={t('view.list')}
          />
          <IconButton
            icon={<Icon name="grid" size={16} color={state.viewMode === 'grid' ? colors.acc : colors.t2} />}
            size={32}
            variant={state.viewMode === 'grid' ? 'active' : 'default'}
            onPress={() => state.setViewMode('grid')}
            accessibilityLabel={t('view.grid')}
          />
        </View>
      </View>

      {/* Play all + Shuffle action bar (hidden in selection mode) */}
      {!state.selectionMode && state.displayTracks.length > 0 && (
        <View className="flex-row items-center gap-2.5 px-5 pb-2.5">
          <Button
            variant="accent"
            size="sm"
            onPress={state.onPlayAll}
            icon={<Icon name="play" size={15} color={colors.accink} />}
          >
            {t('action.playAll')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onPress={state.onShuffle}
            icon={<Icon name="shuffle" size={15} color={colors.t1} />}
          >
            {t('action.shuffle')}
          </Button>
          <Text className="text-bs text-t3 flex-1 text-right font-normal">{state.countText}</Text>
        </View>
      )}
    </>
  );

  const bottom = useBottomOverlayHeight();

  return (
    <View className="flex-1">
      {!landscape && toolbar}

      {/* Track list */}
      <FlatList
        key={`${state.kind}-${state.selectionMode ? 'select' : state.viewMode}-${grid.columns}`}
        ListHeaderComponent={landscape ? toolbar : undefined}
        data={state.displayTracks}
        keyExtractor={(item) => item.id}
        numColumns={state.selectionMode ? 1 : state.viewMode === 'grid' ? grid.columns : 1}
        columnWrapperStyle={!state.selectionMode && state.viewMode === 'grid' ? { gap: 12 } : undefined}
        renderItem={({ item, index }) =>
          !state.selectionMode && state.viewMode === 'grid' ? (
            <Animated.View
              entering={
                !reduceMotion && index < 12
                  ? FadeIn.delay(index * 30)
                      .duration(220)
                      .reduceMotion(ReduceMotion.System)
                  : undefined
              }
              style={grid.cell}
            >
              <Pressable
                onPress={() => playTrack(item, state.displayTracks, state.from)}
                className="p-1 mb-3"
                style={grid.cell}
                accessibilityRole="button"
                accessibilityLabel={t('player:nowPlaying.playTrackBy', { title: item.title, artist: item.artist })}
              >
                <Artwork uri={artworkUrl(item, 300)} size={160} className="rounded-xl" />
                <Text
                  className={cn('text-tm font-medium mt-2', currentTrack?.id === item.id ? 'text-acc' : 'text-t1')}
                  numberOfLines={1}
                >
                  {item.title}
                </Text>
                <Text className="text-bs text-t2" numberOfLines={1}>
                  {item.artist}
                </Text>
              </Pressable>
            </Animated.View>
          ) : (
            <SongRow
              track={item}
              onPress={() => playTrack(item, state.displayTracks, state.from)}
              isActive={currentTrack?.id === item.id}
              index={index}
              showArtwork
              showPlayCount={state.kind === 'mostPlayed'}
              selected={!!state.selectedIds[item.id]}
              onToggleSelect={state.selectionMode ? () => state.toggleSelectTrack(item.id) : undefined}
            />
          )
        }
        refreshControl={
          state.online ? (
            <RefreshControl
              refreshing={state.refreshing}
              onRefresh={state.onRefresh}
              tintColor={colors.acc}
              colors={[colors.acc]}
            />
          ) : undefined
        }
        onEndReached={() => {
          if (state.online && state.pagedQuery?.hasMore && !state.pagedQuery.loadingMore) {
            state.pagedQuery.loadMore();
          }
        }}
        onEndReachedThreshold={0.3}
        ListFooterComponent={
          state.pagedQuery?.loadingMore ? (
            <ActivityIndicator color={colors.acc} size="small" style={{ marginVertical: 12 }} />
          ) : state.pagedQuery?.loadMoreError ? (
            <Pressable
              onPress={state.pagedQuery.loadMore}
              accessibilityRole="button"
              accessibilityLabel={t('trackList.loadMoreErrorAria')}
            >
              <Text className="text-bs text-t3 text-center py-3">{t('trackList.loadMoreRetry')}</Text>
            </Pressable>
          ) : undefined
        }
        ListEmptyComponent={
          <StateView
            loading={state.trackLoading}
            variant={state.viewMode === 'grid' && !state.selectionMode ? 'grid' : 'rows'}
            error={state.trackError}
            onRetry={state.trackRefetch}
            empty={state.emptyText}
            emptyIcon="music-note"
          />
        }
        contentContainerStyle={{
          paddingHorizontal: 12,
          paddingBottom: state.selectionMode ? bottom + SELECTION_BAR_HEIGHT : bottom,
        }}
      />

      <OptionSheet
        visible={state.sortOpen}
        onClose={() => state.setSortOpen(false)}
        gold={!state.online}
        title={t('sort.sortSongs')}
        value={state.sort}
        onSelect={state.setSort}
        options={SORTS}
      />

      {/* Playlist picker sheet for multi-selected tracks */}
      <Sheet visible={state.playlistPickerOpen} onClose={() => state.setPlaylistPickerOpen(false)}>
        <View className="px-6 pb-6">
          <PlaylistPicker
            tracks={state.selectedList}
            onClose={() => {
              state.setPlaylistPickerOpen(false);
              state.onCancelSelection();
            }}
          />
        </View>
      </Sheet>

      {/* Selection Mode Bottom Action Bar */}
      {state.selectionMode && (
        <Animated.View
          entering={reduceMotion ? undefined : FadeInDown.duration(180).reduceMotion(ReduceMotion.System)}
          exiting={reduceMotion ? undefined : FadeOutDown.duration(180).reduceMotion(ReduceMotion.System)}
          className={cn(
            'absolute inset-x-0 border-t border-ln flex-row items-center justify-around px-3 py-2 z-50',
            !glass && 'bg-s1',
          )}
          style={{ bottom: (currentTrack ? MINI_PLAYER_HEIGHT : 0) + TAB_BAR_HEIGHT + insets.bottom }}
        >
          {/* Glass frosts the bar like its tab bar: s1 alone let the rows below read through it. */}
          {glass && <GlassBlur tint={GLASS_BAR_TINT} testID="selection-bar-glass" />}
          <Button
            variant="outline"
            size="sm"
            onPress={state.onAddToQueue}
            disabled={state.selectedCount === 0}
            icon={<Icon name="queue" size={15} color={state.selectedCount === 0 ? colors.t4 : colors.t1} />}
            accessibilityLabel={t('action.addToQueue')}
          >
            {t('trackList.queueShort')}
          </Button>

          <Button
            variant="outline"
            size="sm"
            onPress={state.onAddToPlaylist}
            disabled={state.selectedCount === 0}
            icon={<Icon name="playlist-add" size={15} color={state.selectedCount === 0 ? colors.t4 : colors.t1} />}
            accessibilityLabel={t('row.addToPlaylistTip')}
          >
            {t('trackList.playlistShort')}
          </Button>

          {state.online && (
            <Button
              variant="outline"
              size="sm"
              onPress={state.onDownloadSelected}
              disabled={state.selectedCount === 0}
              icon={<Icon name="download" size={15} color={state.selectedCount === 0 ? colors.t4 : colors.t1} />}
              accessibilityLabel={t('action.download')}
            >
              {t('action.download')}
            </Button>
          )}

          <Button
            variant="outline"
            size="sm"
            onPress={state.onRemoveFromLiked}
            disabled={state.selectedList.filter((track) => !!state.favouriteIds[track.id]).length === 0}
            icon={
              <Icon
                name="heart"
                size={15}
                color={
                  state.selectedList.filter((track) => !!state.favouriteIds[track.id]).length === 0
                    ? colors.t4
                    : colors.red
                }
              />
            }
            accessibilityLabel={t('row.removeFavourite')}
          >
            {t('trackList.unlike')}
          </Button>
        </Animated.View>
      )}
    </View>
  );
};
