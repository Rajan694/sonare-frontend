import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n';
import { View, FlatList, RefreshControl, ScrollView } from 'react-native';
import { useGrid } from '../hooks/useGrid';
import { Text } from '../components/ui/Text';
import { Pressable } from '../components/ui/Pressable';
import { Screen } from '../components/layout/Screen';
import { Header } from '../components/layout/Header';
import { Button } from '../components/ui/Button';
import { Artwork } from '../components/music/Artwork';
import { artworkUrl } from '../data/config';
import { StateView } from '../components/ui/StateView';
import { useModeStore } from '../store/mode';
import { usePlayerStore } from '../store/player';
import { useLibraryStore } from '../store/library';
import { api } from '../data/api';
import { localGroupId } from '../data/queueList';
import { useAsync } from '../data/hooks';
import { useAuthStore } from '../data/auth';
import { GuestPrompt } from '../components/ui/GuestPrompt';
import { songCount } from '../lib/format';
import { cn } from '../lib/cn';
import { SegmentedControl } from '../components/ui/Segmented';
import { useBottomOverlayHeight } from '../hooks/useBottomOverlayHeight';
import { useThemeColors } from '../theme';
import { useNavigation } from '@react-navigation/native';
import { usePhoneTracks } from '../store/localMusic';
import { RecentQueuesList } from '../components/music/RecentQueuesList';
import { TrackListView } from '../components/music/TrackListView';
import Animated, {
  FadeIn,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { springs } from '../lib/motion';
import { DownloadsView } from '../components/music/DownloadsView';
import { useTrackList } from '../hooks/useTrackList';
import type { Track } from '../data/types';

type Tab = 'songs' | 'albums' | 'artists' | 'downloads' | 'queues';

const TABS = [
  { id: 'songs', label: 'tab.songs' },
  { id: 'albums', label: 'tab.albums' },
  { id: 'artists', label: 'tab.artists' },
  { id: 'downloads', label: 'tab.downloads' },
  { id: 'queues', label: 'tab.recentQueues' },
] as const satisfies readonly { id: Tab; label: string }[];

// ---- Offline album/artist grouping ----

interface OfflineAlbum {
  id: string;
  title: string;
  artist: string;
  thumbnail?: string;
  tracks: Track[];
}

interface OfflineArtist {
  id: string;
  name: string;
  thumbnail?: string;
  tracks: Track[];
}

const groupByAlbum = (tracks: Track[]): OfflineAlbum[] => {
  const map = new Map<string, OfflineAlbum>();
  for (const t of tracks) {
    const key = t.album || i18n.t('library:empty.unknownAlbum');
    if (!map.has(key)) {
      map.set(key, { id: key, title: key, artist: t.artist, thumbnail: t.thumbnail, tracks: [] });
    }
    map.get(key)!.tracks.push(t);
  }
  return [...map.values()].sort((a, b) => a.title.localeCompare(b.title));
};

const groupByArtist = (tracks: Track[]): OfflineArtist[] => {
  const map = new Map<string, OfflineArtist>();
  for (const t of tracks) {
    const key = t.artist || i18n.t('library:empty.unknownArtist');
    if (!map.has(key)) {
      map.set(key, { id: key, name: key, thumbnail: t.thumbnail, tracks: [] });
    }
    map.get(key)!.tracks.push(t);
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
};

export const LibraryScreen = () => {
  const grid = useGrid(150, 12);
  const artistGrid = useGrid(96, 8);
  const { t } = useTranslation(['library', 'common', 'player']);

  const navigation = useNavigation<any>();
  const setMode = useModeStore((state) => state.setMode);
  const mode = useModeStore((state) => state.mode);
  const playTrack = usePlayerStore((state) => state.playTrack);
  const favouriteCount = useLibraryStore((state) => Object.keys(state.favouriteIds).length);
  const playlistCount = useLibraryStore((state) => state.playlists.length);
  const [activeTab, setActiveTab] = useState<Tab>('songs');
  const reduceMotion = useReducedMotion();
  const tabIndex = useSharedValue(0);
  const [tabWidths, setTabWidths] = useState<number[]>([]);
  const [tabOffsets, setTabOffsets] = useState<number[]>([]);
  const activeIndex = TABS.findIndex((tab) => tab.id === activeTab);
  useEffect(() => {
    tabIndex.value = reduceMotion ? activeIndex : withSpring(activeIndex, springs.slide);
  }, [activeIndex, reduceMotion, tabIndex]);
  // The tabs are wider than a phone: bring the chosen one into sight, with a part of the one before it.
  const tabsRow = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const activeOffset = tabOffsets[activeIndex] ?? 0;
  useEffect(() => {
    tabsRow.current?.scrollTo({ x: Math.max(0, activeOffset - 80), animated: !reduceMotion });
  }, [activeOffset, reduceMotion]);
  const indicatorStyle = useAnimatedStyle(() => {
    const at = Math.max(0, Math.min(tabIndex.value, TABS.length - 1));
    const lo = Math.floor(at);
    const hi = Math.min(lo + 1, TABS.length - 1);
    const frac = at - lo;
    const x0 = tabOffsets[lo] ?? 0;
    const x1 = tabOffsets[hi] ?? x0;
    const w0 = tabWidths[lo] ?? 0;
    const w1 = tabWidths[hi] ?? w0;
    return { width: w0 + frac * (w1 - w0), transform: [{ translateX: x0 + frac * (x1 - x0) }] };
  });
  const userId = useAuthStore((state) => state.user?.id);
  const online = mode === 'online';

  const songsState = useTrackList({
    kind: 'all',
    enabled: activeTab === 'songs',
  });

  // Switching tabs leaves selection mode (only then: not when selection mode turns on).
  const onCancelSelection = songsState.onCancelSelection;
  useEffect(() => {
    onCancelSelection();
  }, [activeTab, onCancelSelection]);

  const albums = useAsync(() => api.libraryAlbums(), [userId], {
    cacheKey: 'library:albums',
    enabled: online && !!userId && activeTab === 'albums',
    refetchOnFocus: true,
  });

  const artists = useAsync(() => api.libraryArtists(), [userId, favouriteCount, playlistCount], {
    cacheKey: 'library:artists',
    enabled: online && !!userId && activeTab === 'artists',
    refetchOnFocus: true,
  });
  const refreshing = albums.refetching || artists.refetching;

  const phoneTracks = usePhoneTracks();
  const bottom = useBottomOverlayHeight();
  const colors = useThemeColors();
  const offlineAlbums = useMemo(() => groupByAlbum(phoneTracks), [phoneTracks]);
  const offlineArtists = useMemo(() => groupByArtist(phoneTracks), [phoneTracks]);

  return (
    <Screen scrollable={false}>
      {songsState.selectionMode ? (
        <Header
          left={
            <Text className="text-h1 font-semibold text-t1" numberOfLines={1}>
              {t('selection.count', { count: songsState.selectedCount })}
            </Text>
          }
          right={
            <View className="flex-row items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onPress={songsState.onSelectAll}
                accessibilityLabel={t('action.selectAll')}
              >
                {t('action.selectAll')}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onPress={songsState.onCancelSelection}
                accessibilityLabel={t('selection.cancelAria')}
              >
                {t('common:actions.cancel')}
              </Button>
            </View>
          }
        />
      ) : (
        <Header
          left={
            <Text className="text-h1 font-semibold text-t1" numberOfLines={1}>
              {t('common:nav.library')}
            </Text>
          }
          right={
            <SegmentedControl
              options={[
                { value: 'online', label: t('common:mode.online') },
                { value: 'offline', label: t('common:mode.offline') },
              ]}
              value={mode}
              onChange={(value) => {
                if (value === 'offline' && mode === 'online') {
                  navigation.navigate('ModeSwitch', { targetMode: 'offline' });
                } else {
                  setMode(value as 'online' | 'offline');
                }
              }}
              variant="cloud-device"
            />
          }
        />
      )}

      {online && !userId ? (
        <GuestPrompt icon="heart" title={t('guest.libraryTitle')} body={t('guest.libraryBody')} />
      ) : (
        <View className="flex-1">
          {/* Sub-tabs row */}
          <ScrollView
            ref={tabsRow}
            horizontal
            showsHorizontalScrollIndicator={false}
            className="border-b border-ln flex-grow-0"
            contentContainerStyle={{ paddingHorizontal: 14 }}
          >
            <View className="relative flex-row">
              {TABS.map((tab, i) => {
                const isActive = activeTab === tab.id;
                return (
                  <Pressable
                    key={tab.id}
                    onLayout={(e) => {
                      const { x, width } = e.nativeEvent.layout;
                      setTabWidths((prev) => {
                        const next = [...prev];
                        next[i] = width;
                        return next;
                      });
                      setTabOffsets((prev) => {
                        const next = [...prev];
                        next[i] = x;
                        return next;
                      });
                    }}
                    onPress={() => setActiveTab(tab.id)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: isActive }}
                    className="h-[40px] px-3.5 justify-center"
                  >
                    <Text className={cn('text-bm font-medium', isActive ? 'text-t1' : 'text-t3')}>{t(tab.label)}</Text>
                  </Pressable>
                );
              })}
              <Animated.View
                pointerEvents="none"
                style={[indicatorStyle, { position: 'absolute', bottom: 0, left: 0, height: 2 }]}
                className="bg-acc rounded-t-xs"
              />
            </View>
          </ScrollView>

          <Animated.View
            key={activeTab}
            entering={reduceMotion ? undefined : FadeIn.duration(180).reduceMotion(ReduceMotion.System)}
            className="flex-1"
          >
            {activeTab === 'songs' ? (
              <TrackListView state={songsState} />
            ) : activeTab === 'downloads' ? (
              <DownloadsView />
            ) : activeTab === 'queues' ? (
              userId ? (
                <RecentQueuesList paddingBottom={bottom} />
              ) : (
                <GuestPrompt
                  icon="clock"
                  title={t('tab.recentQueues')}
                  body={t('player:recentQueues.requireAccount')}
                />
              )
            ) : !online ? (
              activeTab === 'albums' ? (
                offlineAlbums.length === 0 ? (
                  <StateView empty={t('trackList.emptyOfflineAll')} emptyIcon="disc" />
                ) : (
                  <FlatList
                    key={`offline-albums-${grid.columns}`}
                    data={offlineAlbums}
                    keyExtractor={(a) => a.id}
                    numColumns={grid.columns}
                    columnWrapperStyle={{ gap: 12 }}
                    renderItem={({ item, index }) => (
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
                          onPress={() =>
                            playTrack(item.tracks[0], item.tracks, {
                              kind: 'Library',
                              name: item.title,
                              id: localGroupId('album', item.tracks[0].album ?? ''),
                            })
                          }
                          className="p-1 mb-3"
                          style={grid.cell}
                          accessibilityRole="button"
                          accessibilityLabel={t('player:queuePanel.trackBy', {
                            title: item.title,
                            artist: item.artist,
                          })}
                        >
                          <Artwork uri={artworkUrl(item, 300)} size={160} className="rounded-xl" />
                          <Text className="text-tm font-medium mt-2 text-t1" numberOfLines={1}>
                            {item.title}
                          </Text>
                          <Text className="text-bs text-t2" numberOfLines={1}>
                            {songCount(item.tracks.length)}
                          </Text>
                        </Pressable>
                      </Animated.View>
                    )}
                    contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 14, paddingBottom: bottom }}
                  />
                )
              ) : offlineArtists.length === 0 ? (
                <StateView empty={t('trackList.emptyOfflineAll')} emptyIcon="user" />
              ) : (
                <FlatList
                  key={`offline-artists-${artistGrid.columns}`}
                  data={offlineArtists}
                  keyExtractor={(a) => a.id}
                  numColumns={artistGrid.columns}
                  columnWrapperStyle={{ gap: 8 }}
                  renderItem={({ item, index }) => (
                    <Animated.View
                      entering={
                        !reduceMotion && index < 12
                          ? FadeIn.delay(index * 30)
                              .duration(220)
                              .reduceMotion(ReduceMotion.System)
                          : undefined
                      }
                      style={artistGrid.cell}
                    >
                      <Pressable
                        onPress={() =>
                          playTrack(item.tracks[0], item.tracks, {
                            kind: 'Library',
                            name: item.name,
                            id: localGroupId('artist', item.name),
                          })
                        }
                        className="items-center gap-1.5 mb-4"
                        style={artistGrid.cell}
                        accessibilityRole="button"
                        accessibilityLabel={item.name}
                      >
                        <Artwork uri={artworkUrl(item, 140)} size={96} rings className="rounded-full" />
                        <Text className="text-tm font-medium text-t1 text-center" numberOfLines={1}>
                          {item.name}
                        </Text>
                        <Text className="text-bs text-t3 text-center" numberOfLines={1}>
                          {songCount(item.tracks.length)}
                        </Text>
                      </Pressable>
                    </Animated.View>
                  )}
                  contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 14, paddingBottom: bottom }}
                />
              )
            ) : activeTab === 'albums' ? (
              <FlatList
                key={`albums-${grid.columns}`}
                data={albums.data?.items ?? []}
                keyExtractor={(a) => a.id}
                numColumns={grid.columns}
                columnWrapperStyle={{ gap: 12 }}
                renderItem={({ item, index }) => (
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
                      onPress={() => navigation.navigate('Album', { id: item.id })}
                      className="p-1 mb-3"
                      style={grid.cell}
                      accessibilityRole="button"
                      accessibilityLabel={t('player:queuePanel.trackBy', { title: item.title, artist: item.artist })}
                    >
                      <Artwork uri={artworkUrl(item, 300)} size={160} className="rounded-xl" />
                      <Text className="text-tm font-medium mt-2 text-t1" numberOfLines={1}>
                        {item.title}
                      </Text>
                      <Text className="text-bs text-t2" numberOfLines={1}>
                        {item.artist}
                      </Text>
                    </Pressable>
                  </Animated.View>
                )}
                refreshControl={
                  <RefreshControl
                    refreshing={refreshing}
                    onRefresh={albums.refetch}
                    tintColor={colors.acc}
                    colors={[colors.acc]}
                  />
                }
                ListEmptyComponent={
                  <StateView
                    loading={albums.loading && !albums.data}
                    variant="grid"
                    error={albums.error}
                    onRetry={albums.refetch}
                    empty={t('empty.albumsMobile')}
                    emptyIcon="disc"
                  />
                }
                contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 14, paddingBottom: bottom }}
              />
            ) : (
              <FlatList
                key={`artists-${artistGrid.columns}`}
                data={artists.data?.items ?? []}
                keyExtractor={(a) => a.id}
                numColumns={artistGrid.columns}
                columnWrapperStyle={{ gap: 8 }}
                renderItem={({ item, index }) => (
                  <Animated.View
                    entering={
                      !reduceMotion && index < 12
                        ? FadeIn.delay(index * 30)
                            .duration(220)
                            .reduceMotion(ReduceMotion.System)
                        : undefined
                    }
                    style={artistGrid.cell}
                  >
                    <Pressable
                      onPress={() => navigation.navigate('Artist', { id: item.id })}
                      className="items-center gap-1.5 mb-4"
                      style={artistGrid.cell}
                      accessibilityRole="button"
                      accessibilityLabel={item.name}
                    >
                      <Artwork uri={artworkUrl(item, 140)} size={96} rings className="rounded-full" />
                      <Text className="text-tm font-medium text-t1 text-center" numberOfLines={1}>
                        {item.name}
                      </Text>
                      <Text className="text-bs text-t3 text-center" numberOfLines={1}>
                        {item.following
                          ? t('artist.following')
                          : item.songCount
                            ? songCount(item.songCount)
                            : t('artist.fallback')}
                      </Text>
                    </Pressable>
                  </Animated.View>
                )}
                refreshControl={
                  <RefreshControl
                    refreshing={refreshing}
                    onRefresh={artists.refetch}
                    tintColor={colors.acc}
                    colors={[colors.acc]}
                  />
                }
                ListEmptyComponent={
                  <StateView
                    loading={artists.loading && !artists.data}
                    variant="grid"
                    error={artists.error}
                    onRetry={artists.refetch}
                    empty={t('empty.artistsMobile')}
                    emptyIcon="user"
                  />
                }
                contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 14, paddingBottom: bottom }}
              />
            )}
          </Animated.View>
        </View>
      )}
    </Screen>
  );
};
