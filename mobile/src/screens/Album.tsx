import React from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View, FlatList, RefreshControl } from 'react-native';
import { Text } from '../components/ui/Text';
import { Pressable } from '../components/ui/Pressable';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Screen } from '../components/layout/Screen';
import { Header } from '../components/layout/Header';
import { Artwork } from '../components/music/Artwork';
import { Ambient } from '../components/music/Ambient';
import { SongRow } from '../components/music/SongRow';
import { DownloadAllButton } from '../components/music/DownloadAllButton';
import { Badge } from '../components/ui/Badge';
import { IconButton } from '../components/ui/IconButton';
import { StateView, DetailHeaderSkeleton } from '../components/ui/StateView';
import { LoadMore } from '../components/ui/LoadMore';
import { usePlayerStore } from '../store/player';
import { albumMeta } from '../../../shared/catalog/meta';
import { api } from '../data/api';
import { useSavedAlbum } from '../data/savedAlbums';
import { artworkUrl } from '../data/config';
import { useAsync } from '../data/hooks';
import { usePagedList } from '../hooks/usePagedList';
import type { Track } from '../data/types';
import { roughDuration, songCount } from '../lib/format';
import { playShuffled } from '../lib/playShuffled';
import { requireAccount } from '../data/accountGate';
import { useBottomOverlayHeight } from '../hooks/useBottomOverlayHeight';
import { useCollectionMenuStore, queueCollection } from '../store/collectionMenu';
import Icon from '../components/ui/Icon';
import { listMs } from '../../../shared/player/queueTime';
import { useThemeColors, useHardShadows } from '../theme';

export const AlbumScreen = () => {
  const navigation = useNavigation<any>();
  const { t } = useTranslation(['library', 'common']);
  const { id } = useRoute<any>().params as { id: string };
  const playTrack = usePlayerStore((state) => state.playTrack);
  const currentTrack = usePlayerStore((state) => state.currentTrack);
  const isPlaying = usePlayerStore((state) => state.isPlaying);
  const setIsPlaying = usePlayerStore((state) => state.setIsPlaying);
  const shuffle = usePlayerStore((state) => state.shuffle);
  const toggleShuffle = usePlayerStore((state) => state.toggleShuffle);

  const album = useAsync(() => api.album(id), [id]);
  const from = album.data ? { kind: 'Album', name: album.data.title, id } : undefined;
  const tracksQuery = usePagedList<Track>((cursor) => api.albumTracks(id, cursor), [id]);
  const tracks = tracksQuery.items;
  const info = album.data;
  const bottom = useBottomOverlayHeight();
  const colors = useThemeColors();
  const hard = useHardShadows();
  const refreshing = album.refetching || tracksQuery.refetching;
  const onRefresh = () => {
    album.refetch();
    tracksQuery.refetch();
  };

  const { isSaved: favourite, toggle: toggleFavourite } = useSavedAlbum(
    id,
    t('account.saveAlbums'),
    info ? albumMeta(info) : undefined,
  );

  // The same "3 h 9 min" as the queue and the desktop app.
  const totalDurationMs = listMs(tracks);

  const metaParts = [
    t('album.fallback'),
    info?.year,
    info?.trackCount || tracks.length ? songCount(info?.trackCount || tracks.length) : null,
    totalDurationMs > 0 ? roughDuration(totalDurationMs) : null,
  ].filter(Boolean);
  const meta = metaParts.join(' · ');

  const playAll = () => {
    if (!tracks.length) return;
    if (shuffle) toggleShuffle();
    playTrack(tracks[0], tracks, from);
  };

  const isCurrentAlbumPlaying = isPlaying && currentTrack && tracks.some((x) => x.id === currentTrack.id);

  return (
    <Screen scrollable={false}>
      <Ambient uri={artworkUrl(info, 64)} />
      <Header
        title={<Text className="text-ll font-medium text-t2">{t('album.fallback')}</Text>}
        left={
          <IconButton
            icon={<Icon name="back" size={20} color={colors.t1} />}
            onPress={() => navigation.goBack()}
            accessibilityLabel={t('common:actions.goBack')}
          />
        }
      />

      <FlatList
        data={tracks}
        keyExtractor={(item, index) => `${item.id}:${index}`}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.acc} colors={[colors.acc]} />
        }
        ListHeaderComponent={
          !info && album.loading ? (
            <DetailHeaderSkeleton label={t('common:status.loading')} />
          ) : (
            <View className="px-5 pt-2 pb-4 items-center">
              <View className="items-center mb-3.5">
                <Artwork uri={artworkUrl(info, 300)} size={200} rings className="rounded-lg shadow-e4" />
              </View>

              <View className="items-center gap-1 mb-3">
                <Text className="text-h1 font-semibold text-t1 text-center" numberOfLines={2}>
                  {info?.title ?? ' '}
                </Text>
                {info?.artist ? (
                  info.artistId && !String(info.artistId).startsWith('local:') ? (
                    <Pressable
                      onPress={() => navigation.navigate('Artist', { id: info.artistId })}
                      className="min-h-[48px] justify-center px-2"
                      hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
                      accessibilityRole="button"
                      accessibilityLabel={info.artist}
                    >
                      <Text className="text-tm font-medium text-t2 text-center">{info.artist}</Text>
                    </Pressable>
                  ) : (
                    <Text className="text-tm font-medium text-t2 text-center">{info.artist}</Text>
                  )
                ) : null}
                {meta ? <Text className="text-t3 text-bs text-center mt-0.5">{meta}</Text> : null}
              </View>

              {/* Badges row: nothing until the album itself has loaded — before that the
                source is unknown, so "Needs internet" would be a guess. */}
              {info ? (
                <View className="flex-row items-center gap-2 mb-4">
                  <Badge
                    label={info.source === 'local' ? t('album.onThisDevice') : t('album.needsInternet')}
                    variant={info.source === 'local' ? 'local' : 'cloud'}
                    icon={
                      <Icon
                        name={info.source === 'local' ? 'smartphone' : 'cloud'}
                        size={10}
                        color={info.source === 'local' ? colors.goldtx : colors.acc}
                      />
                    }
                  />
                  {info.downloaded && <Badge label={t('downloads.downloaded')} variant="download" />}
                </View>
              ) : (
                <View className="mb-4" />
              )}

              {/* Actions Bar */}
              <View className="flex-row items-center justify-between w-full pt-1 px-1">
                <View className="flex-row items-center gap-1">
                  <IconButton
                    icon={
                      <Icon
                        name={favourite ? 'heart-filled' : 'heart'}
                        size={20}
                        color={favourite ? colors.acc : colors.t2}
                      />
                    }
                    size={44}
                    onPress={toggleFavourite}
                    accessibilityLabel={t('album.favourite')}
                  />
                  <IconButton
                    icon={<Icon name="playlist" size={20} color={colors.t2} />}
                    size={44}
                    onPress={async () => {
                      if (tracks.length > 0 && info) {
                        await queueCollection({ kind: 'album', item: info }, tracks, tracksQuery.hasMore);
                      }
                    }}
                    accessibilityLabel={t('menu.addToQueue')}
                  />
                  <IconButton
                    icon={<Icon name="plus" size={20} color={colors.t2} />}
                    size={44}
                    disabled={!tracks.length}
                    onPress={() => {
                      if (info && tracks.length > 0) {
                        requireAccount(t('account.createPlaylists'), () => {
                          useCollectionMenuStore.getState().open(
                            { kind: 'album', item: info },
                            {
                              view: 'playlists',
                              tracks: tracksQuery.hasMore ? undefined : tracks,
                            },
                          );
                        });
                      }
                    }}
                    accessibilityLabel={t('common:dialog.addToPlaylist')}
                  />
                  <DownloadAllButton tracks={tracks} />
                </View>

                <View className="flex-row items-center gap-3">
                  <IconButton
                    icon={<Icon name="shuffle" size={20} color={shuffle ? colors.acc : colors.t1} />}
                    size={44}
                    variant="bordered"
                    onPress={() => playShuffled(tracks, from)}
                    accessibilityLabel={t('action.shuffle')}
                    disabled={!tracks.length}
                  />
                  <Pressable
                    onPress={() => {
                      if (isCurrentAlbumPlaying) {
                        setIsPlaying(false);
                      } else {
                        playAll();
                      }
                    }}
                    disabled={!tracks.length}
                    accessibilityRole="button"
                    accessibilityLabel={t('album.play')}
                    className="w-14 h-14 rounded-full items-center justify-center bg-acc border-btn border-ln shadow-glow-acc"
                    style={hard.play}
                  >
                    <Icon name={isCurrentAlbumPlaying ? 'pause' : 'play'} size={24} color={colors.accink} />
                  </Pressable>
                </View>
              </View>
            </View>
          )
        }
        renderItem={({ item, index }) => (
          <SongRow
            track={item}
            onPress={() => playTrack(item, tracks, from)}
            isActive={currentTrack?.id === item.id}
            showArtwork={false}
            index={index}
            showIndex
          />
        )}
        ListEmptyComponent={
          // Either query failing shows the error, so Retry refetches both: retrying only
          // the tracks left a failed album-info load stuck on the error screen.
          <StateView
            loading={tracksQuery.loading || album.loading}
            variant="rows"
            error={tracksQuery.error || album.error}
            onRetry={onRefresh}
            empty={t('album.noSongs')}
            emptyIcon="disc"
          />
        }
        onEndReached={() => {
          if (tracksQuery.hasMore && !tracksQuery.loadingMore && !tracksQuery.loadMoreError) tracksQuery.loadMore();
        }}
        onEndReachedThreshold={0.3}
        ListFooterComponent={
          tracksQuery.loadingMore ? (
            <View className="py-4" accessibilityLabel={t('common:status.loading')}>
              <ActivityIndicator color={colors.acc} size="small" />
            </View>
          ) : tracksQuery.loadMoreError ? (
            <LoadMore loading={false} failed onPress={tracksQuery.loadMore} />
          ) : undefined
        }
        contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: bottom }}
      />
    </Screen>
  );
};
