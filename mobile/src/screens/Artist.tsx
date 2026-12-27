import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View, FlatList, ScrollView, RefreshControl } from 'react-native';
import { Text } from '../components/ui/Text';
import { Pressable } from '../components/ui/Pressable';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Screen } from '../components/layout/Screen';
import { Header } from '../components/layout/Header';
import { IconButton } from '../components/ui/IconButton';
import { Button } from '../components/ui/Button';
import { SongRow } from '../components/music/SongRow';
import { Artwork } from '../components/music/Artwork';
import { Ambient } from '../components/music/Ambient';
import { StateView, DetailHeaderSkeleton } from '../components/ui/StateView';
import { usePlayerStore } from '../store/player';
import { api } from '../data/api';
import { artworkUrl } from '../data/config';
import { useAsync } from '../data/hooks';
import { requireAccount } from '../data/accountGate';
import { useAuthStore } from '../data/auth';
import { playShuffled } from '../lib/playShuffled';
import Icon from '../components/ui/Icon';
import { useBottomOverlayHeight } from '../hooks/useBottomOverlayHeight';
import { showErrorSnackbar, showSnackbar } from '../store/snackbar';
import { useThemeColors, useHardShadows } from '../theme';

export const ArtistScreen = () => {
  const navigation = useNavigation<any>();
  const { t } = useTranslation(['library', 'common']);
  const { id } = useRoute<any>().params as { id: string };
  const playTrack = usePlayerStore((state) => state.playTrack);
  const currentTrack = usePlayerStore((state) => state.currentTrack);
  const isPlaying = usePlayerStore((state) => state.isPlaying);
  const setIsPlaying = usePlayerStore((state) => state.setIsPlaying);
  const shuffle = usePlayerStore((state) => state.shuffle);

  // Following is per account, so re-read it when someone signs in or out.
  const userId = useAuthStore((state) => state.user?.id);
  const artist = useAsync(() => api.artist(id), [id, userId]);
  const from = artist.data ? { kind: 'Artist', name: artist.data.name, id } : undefined;
  const top = useAsync(() => api.artistTopTracks(id, 5), [id]);
  const albums = useAsync(() => api.artistAlbums(id), [id]);
  const tracks = top.data?.items ?? [];
  const info = artist.data;
  const bottom = useBottomOverlayHeight();
  const colors = useThemeColors();
  const hard = useHardShadows();
  const refreshing = artist.refetching || top.refetching || albums.refetching;
  const onRefresh = () => {
    artist.refetch();
    top.refetch();
    albums.refetch();
  };

  const [following, setFollowing] = useState(false);
  useEffect(() => setFollowing(!!info?.following), [info?.following]);

  const toggleFollow = () =>
    requireAccount(t('account.followArtists'), async () => {
      const next = !following;
      setFollowing(next);
      await api
        .setFollowing(id, next, info ?? undefined)
        .then(() => {
          showSnackbar({
            title: t(next ? 'library:artist.follow' : 'library:artist.unfollow'),
            subtitle: info?.name,
            icon: next ? 'heart-filled' : 'heart',
          });
        })
        .catch((e) => {
          setFollowing(!next);
          showErrorSnackbar(
            e,
            () => void toggleFollow(),
            t(next ? 'library:toast.couldNotFollowArtist' : 'library:toast.couldNotUnfollowArtist'),
          );
        });
    });

  const shufflePlay = () => {
    playShuffled(tracks, from);
  };

  const isCurrentArtistPlaying = isPlaying && currentTrack && tracks.some((x) => x.id === currentTrack.id);

  return (
    <Screen scrollable={false}>
      <Ambient uri={artworkUrl(info, 64)} />
      <Header
        title={<Text className="text-ll font-medium text-t2">{t('artist.fallback')}</Text>}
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
          !info && artist.loading ? (
            <DetailHeaderSkeleton round label={t('common:status.loading')} />
          ) : (
            <View>
              <View className="px-5 pt-2 pb-4 items-center">
                <Artwork uri={artworkUrl(info, 300)} size={132} rings className="rounded-full mb-3 shadow-e4" />
                <View className="items-center gap-1 mb-3">
                  <Text className="text-h1 font-semibold text-t1 text-center">{info?.name ?? ' '}</Text>
                  {info?.albumCount ? (
                    <Text className="text-t3 text-bs">{t('artist.albumsCount', { count: info.albumCount })}</Text>
                  ) : null}
                </View>

                <View className="flex-row items-center gap-3">
                  <Button
                    variant={following ? 'outline' : 'accent'}
                    size="sm"
                    onPress={toggleFollow}
                    accessibilityLabel={following ? t('artist.unfollow') : t('artist.follow')}
                    icon={following ? <Icon name="heart-filled" size={14} color={colors.acc} /> : undefined}
                  >
                    {following ? t('artist.following') : t('artist.follow')}
                  </Button>
                  <IconButton
                    icon={<Icon name="shuffle" size={19} color={shuffle ? colors.acc : colors.t1} />}
                    size={40}
                    variant="bordered"
                    onPress={shufflePlay}
                    disabled={!tracks.length}
                    accessibilityLabel={t('action.shuffle')}
                  />
                  <Pressable
                    onPress={() => {
                      if (isCurrentArtistPlaying) {
                        setIsPlaying(false);
                      } else if (tracks.length) {
                        playTrack(tracks[0], tracks, from);
                      }
                    }}
                    disabled={!tracks.length}
                    accessibilityRole="button"
                    accessibilityLabel={t('artist.play')}
                    className="w-12 h-12 rounded-full items-center justify-center bg-acc border-btn border-ln shadow-glow-acc"
                    style={hard.play}
                  >
                    <Icon name={isCurrentArtistPlaying ? 'pause' : 'play'} size={21} color={colors.accink} />
                  </Pressable>
                </View>
              </View>

              {/* The list is inset 12px; 8 more puts headings on the 20px page margin. */}
              <View className="px-2 pt-3 pb-1">
                <Text className="text-h2 font-semibold text-t1">{t('artist.popular')}</Text>
              </View>
            </View>
          )
        }
        renderItem={({ item, index }) => (
          <SongRow
            track={item}
            onPress={() => playTrack(item, tracks, from)}
            isActive={currentTrack?.id === item.id}
            index={index}
            showIndex
          />
        )}
        ListFooterComponent={
          albums.error ? (
            // The albums strip failed on its own: say so where it belongs, with a Retry
            // that refetches everything (the tracks above are fine, but one tap is simpler).
            <View className="mt-4 mb-8 px-2">
              <StateView error={albums.error} onRetry={onRefresh} />
            </View>
          ) : (albums.data?.items.length ?? 0) > 0 ? (
            <View className="mt-4 mb-8">
              <View className="flex-row items-baseline justify-between px-2 mb-3">
                <Text className="text-h2 font-semibold text-t1">{t('artist.albums')}</Text>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 12, paddingHorizontal: 8 }}
              >
                {albums.data!.items.map((a) => (
                  <Pressable
                    key={a.id}
                    onPress={() => navigation.push('Album', { id: a.id })}
                    className="w-[124px]"
                    accessibilityRole="button"
                    accessibilityLabel={a.title}
                  >
                    <Artwork uri={artworkUrl(a, 300)} size={124} rings className="rounded-md mb-2" />
                    <Text className="text-t1 text-tm font-medium truncate" numberOfLines={1}>
                      {a.title}
                    </Text>
                    {a.year ? (
                      <Text className="text-t2 text-bs truncate" numberOfLines={1}>
                        {a.year}
                      </Text>
                    ) : null}
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          // Any of the three failing shows here, so Retry refetches all of them.
          <StateView
            loading={top.loading || artist.loading}
            variant="rows"
            error={top.error || artist.error}
            onRetry={onRefresh}
            empty={t('artist.noSongs')}
            emptyIcon="user"
          />
        }
        contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: bottom }}
      />
    </Screen>
  );
};
