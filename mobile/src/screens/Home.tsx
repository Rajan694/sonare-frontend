import React, { useCallback } from 'react';
import { View, ScrollView, RefreshControl } from 'react-native';
import { Text } from '../components/ui/Text';
import { Pressable } from '../components/ui/Pressable';
import { useNavigation } from '@react-navigation/native';
import { Screen } from '../components/layout/Screen';
import { Header } from '../components/layout/Header';
import { SegmentedControl } from '../components/ui/Segmented';
import { SongRow } from '../components/music/SongRow';
import { IconButton } from '../components/ui/IconButton';
import { Artwork } from '../components/music/Artwork';
import { StateView } from '../components/ui/StateView';
import { SkeletonBlock } from '../components/ui/Skeleton';
import { Button } from '../components/ui/Button';
import { useModeStore } from '../store/mode';
import { useNetworkStore } from '../store/network';
import { usePlayerStore } from '../store/player';
import { useAuthStore } from '../data/auth';
import { useLibraryStore } from '../store/library';
import { api } from '../data/api';
import { artworkUrl } from '../data/config';
import { useAsync } from '../data/hooks';
import type { Track } from '../data/types';
import { usePhoneTracks } from '../store/localMusic';
import { formatDuration } from '../lib/format';
import { cn } from '../lib/cn';
import { useBottomOverlayHeight } from '../hooks/useBottomOverlayHeight';
import Icon from '../components/ui/Icon';
import { YouMayLike } from '../components/ai/YouMayLike';
import { useUpdateWaiting } from '../components/UpdatePrompt';
import { useThemeColors, useHardShadows } from '../theme';
import { useTranslation } from 'react-i18next';
import { useCachedStreamTracks } from '../store/streamCache';
import i18n from '../i18n';

const greeting = (now = new Date()) => {
  const h = now.getHours();
  const part = h < 5 ? 'night' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : h < 21 ? 'evening' : 'night';
  const day = new Intl.DateTimeFormat(i18n.language, { weekday: 'long' }).format(now);
  return i18n.t(`home:greetingDay.${part}`, { day });
};

/** Recently played can include another device's local files; only server tracks play here. */
const playable = (tracks: Track[] | undefined): Track[] => {
  const seen = new Set<string>();
  return (tracks ?? []).filter((t) => t.source === 'server' && !seen.has(t.id) && seen.add(t.id));
};

export const HomeScreen = () => {
  const { t } = useTranslation(['home', 'common']);
  const navigation = useNavigation<any>();
  const mode = useModeStore((state) => state.mode);
  const setMode = useModeStore((state) => state.setMode);
  const user = useAuthStore((s) => s.user);
  const signedIn = useAuthStore((s) => s.status === 'signedIn');
  const playTrack = usePlayerStore((state) => state.playTrack);
  const currentTrack = usePlayerStore((state) => state.currentTrack);
  const isPlaying = usePlayerStore((state) => state.isPlaying);
  const setIsPlaying = usePlayerStore((state) => state.setIsPlaying);

  const online = mode === 'online';
  const updateWaiting = useUpdateWaiting();
  const connected = useNetworkStore((s) => s.connected);
  const offlineTracks = usePhoneTracks();
  // Streamed songs the phone saved whole: they play offline too.
  const cachedTracks = useCachedStreamTracks();
  const playableOffline = offlineTracks.length + cachedTracks.length;
  // History and favourites belong to an account; guests just get the catalog.
  const recent = useAsync(() => api.recentlyPlayed(12), [user?.id], {
    cacheKey: 'home:recent',
    enabled: online && signedIn,
    refetchOnFocus: true,
  });
  // Re-read favourites when a heart is toggled anywhere (including a like made while signing in).
  const favouriteCount = useLibraryStore((s) => Object.keys(s.favouriteIds).length);
  const favourites = useAsync(() => api.favourites(), [user?.id, favouriteCount, online], {
    cacheKey: 'home:favourites',
    enabled: online && signedIn,
    refetchOnFocus: true,
  });
  const notPlayed = useAsync(() => api.notPlayedLately(20), [user?.id, online], {
    cacheKey: 'home:notPlayed',
    enabled: online && signedIn,
    refetchOnFocus: true,
  });
  const trending = useAsync(() => api.trending(20), [], { enabled: online, cacheKey: 'home:trending' });

  const recentTracks = signedIn ? playable(recent.data?.items) : [];
  const favouriteTracks = signedIn ? playable(favourites.data?.items) : [];
  const notPlayedTracks = signedIn && online && !notPlayed.error ? playable(notPlayed.data?.items) : [];
  const trendingTracks = trending.data?.items ?? [];
  const resume = currentTrack ?? (online ? recentTracks[0] : null);
  const bottom = useBottomOverlayHeight();
  const colors = useThemeColors();
  const hard = useHardShadows();
  // Continue listening already shows `resume`: Jump back in starts with the next song.
  const jumpBackIn = recentTracks.filter((track) => track.id !== resume?.id).slice(0, 4);
  // History still on its way (a cold start on a slow connection): its sections keep their place,
  // so Trending doesn't jump down the screen when it lands. Only on the first load: a reload
  // (switching back to Online) of a shelf that last came back empty or failed doesn't flash a
  // placeholder that then disappears.
  const firstLoad = React.useRef({ recent: true, notPlayed: true, favourites: true });
  const recentPending = online && signedIn && firstLoad.current.recent && recent.loading && !recent.data;
  // The other shelves hold their place the same way, each until its own list lands.
  const notPlayedPending = online && signedIn && firstLoad.current.notPlayed && notPlayed.loading && !notPlayed.data;
  const favouritesPending =
    online && signedIn && firstLoad.current.favourites && favourites.loading && !favourites.data;
  React.useEffect(() => {
    if (!online || !signedIn) return;
    if (!recent.loading) firstLoad.current.recent = false;
    if (!notPlayed.loading) firstLoad.current.notPlayed = false;
    if (!favourites.loading) firstLoad.current.favourites = false;
  }, [online, signedIn, recent.loading, notPlayed.loading, favourites.loading]);

  const refreshing = recent.refetching || favourites.refetching || notPlayed.refetching || trending.refetching;
  const refresh = useCallback(() => {
    if (!online) return;
    recent.refetch();
    if (signedIn) {
      favourites.refetch();
      notPlayed.refetch();
    }
    trending.refetch();
  }, [online, signedIn, recent, favourites, notPlayed, trending]);

  const onResume = () => {
    if (!resume) return;
    if (currentTrack?.id === resume.id) setIsPlaying(!isPlaying);
    else
      playTrack(resume, recentTracks, {
        kind: 'Recently played',
        name: t('tilesTitle.jumpBackIn'),
        nameKey: 'home:tilesTitle.jumpBackIn',
      });
  };

  const firstName = user?.displayName?.split(' ')[0] || (signedIn ? user?.displayName : null);

  return (
    <Screen scrollable={false}>
      <Header
        left={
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
        right={
          <View className="flex-row items-center gap-1">
            <IconButton
              icon={<Icon name="search" size={20} color={colors.t2} />}
              size={40}
              onPress={() => navigation.navigate('Search')}
              accessibilityLabel={online ? t('common:actions.search') : t('common:actions.searchThisDevice')}
            />
            {!online && (
              <IconButton
                icon={<Icon name="folder" size={20} color={colors.t2} />}
                size={40}
                onPress={() => navigation.navigate('Folders')}
                accessibilityLabel={t('musicFolders')}
              />
            )}
            {/* Profile and settings in one place; for guests Settings starts with Sign in / Create account. */}
            <Pressable
              onPress={() => navigation.navigate('Settings')}
              accessibilityRole="button"
              accessibilityLabel={updateWaiting ? t('profileUpdate') : t('common:update.profileAndSettings')}
              hitSlop={9}
              className={cn(
                'w-[30px] h-[30px] rounded-full items-center justify-center ml-1',
                firstName ? 'bg-acc' : 'bg-s3',
              )}
            >
              {firstName ? (
                <Text className="text-accink text-bm font-semibold">{firstName.charAt(0).toUpperCase()}</Text>
              ) : (
                <Icon name="user" size={16} color={colors.t2} />
              )}
              {updateWaiting && (
                <View
                  testID="update-dot"
                  className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-red border-2 border-bg"
                />
              )}
            </Pressable>
          </View>
        }
      />

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingBottom: bottom }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.acc} colors={[colors.acc]} />
        }
      >
        <View className="px-5 pt-1 pb-6 gap-[22px]">
          {online ? (
            <>
              {/* Online Mode with no connection: say so now, with what still plays. */}
              {!connected && (
                <View
                  className="flex-row items-center gap-2.5 p-2.5 px-3.5 bg-goldbg border border-goldbg2 rounded-md"
                  accessibilityRole="alert"
                >
                  <Icon name="wifi-off" size={18} color={colors.goldtx} />
                  <View className="flex-1 gap-0.5">
                    <Text className="text-ll font-semibold text-goldtx">{t('offline')}</Text>
                    <Text className="text-t2 text-bs">
                      {playableOffline ? t('songsCanStillPlay', { count: playableOffline }) : t('songsNeedInternet')}
                    </Text>
                  </View>
                  {playableOffline > 0 && (
                    <Button variant="outline" size="sm" onPress={() => setMode('offline')}>
                      {t('common:banner.switchToOffline')}
                    </Button>
                  )}
                </View>
              )}

              <View className="gap-0.5">
                <Text className="text-t3 text-bs">{greeting()}</Text>
                <Text className="text-h1 font-semibold text-t1">
                  {firstName ? t('greeting.user', { name: firstName }) : t('greeting.guest')}
                </Text>
              </View>

              {!resume && recentPending && (
                <View accessibilityLabel={t('loading')}>
                  <SkeletonBlock width="100%" height={94} className="rounded-lg" />
                </View>
              )}

              {resume && (
                <Pressable
                  onPress={onResume}
                  className="bg-s1 border border-ln rounded-lg p-3 flex-row items-center gap-3.5"
                  style={hard.card}
                  accessibilityRole="button"
                  accessibilityLabel={t('continueListeningTo', { title: resume.title })}
                >
                  <Artwork uri={artworkUrl(resume, 140)} size={68} rings className="rounded-sm" />
                  <View className="flex-1 gap-1.5 justify-center min-w-0">
                    <Text className="text-t3 text-ov font-semibold uppercase">
                      {t('resumeSection.continueListening')}
                    </Text>
                    <Text className="text-t1 text-tm font-medium truncate" numberOfLines={1}>
                      {resume.title}
                    </Text>
                    <ResumeProgress showTime={currentTrack?.id === resume.id} fallback={resume.artist} />
                  </View>
                  <View
                    className="w-[52px] h-[52px] rounded-full items-center justify-center bg-acc border-btn border-ln shadow-glow-acc flex-none"
                    style={hard.play}
                  >
                    <Icon
                      name={currentTrack?.id === resume.id && isPlaying ? 'pause' : 'play'}
                      size={22}
                      color={colors.accink}
                    />
                  </View>
                </Pressable>
              )}

              {!signedIn && (
                <View className="bg-s1 rounded-lg p-4 border border-ln" style={hard.card}>
                  <Text className="text-t1 text-tm font-semibold mb-1">{t('guestBanner.title')}</Text>
                  <Text className="text-t2 text-bs mb-3">{t('guestBanner.descMobile')}</Text>
                  <View className="flex-row gap-2">
                    <Button
                      variant="accent"
                      size="sm"
                      onPress={() => navigation.navigate('SignIn', { mode: 'signup' })}
                    >
                      {t('guestBanner.create')}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onPress={() => navigation.navigate('SignIn', { mode: 'signin' })}
                    >
                      {t('common:actions.signIn')}
                    </Button>
                  </View>
                </View>
              )}

              {/* Jump back in (2x2 grid) */}
              {recentPending && (
                <View className="gap-3">
                  <Text className="text-h2 font-semibold text-t1">{t('tilesTitle.jumpBackIn')}</Text>
                  <View className="flex-row flex-wrap justify-between" style={{ rowGap: 10 }}>
                    {[0, 1, 2, 3].map((i) => (
                      <SkeletonBlock key={i} width="100%" height={58} className="w-[48.5%] rounded-sm opacity-60" />
                    ))}
                  </View>
                </View>
              )}
              {jumpBackIn.length > 0 && (
                <View className="gap-3">
                  <Text className="text-h2 font-semibold text-t1">{t('tilesTitle.jumpBackIn')}</Text>
                  <View className="flex-row flex-wrap justify-between" style={{ rowGap: 10 }}>
                    {jumpBackIn.map((track) => (
                      <View key={track.id} className="w-[48.5%]">
                        <Pressable
                          onPress={() =>
                            playTrack(track, recentTracks, {
                              kind: 'Recently played',
                              name: t('tilesTitle.jumpBackIn'),
                              nameKey: 'home:tilesTitle.jumpBackIn',
                            })
                          }
                          className="bg-s2 border border-ln rounded-sm p-2 pr-3.5 flex-row items-center gap-3"
                          accessibilityRole="button"
                          accessibilityLabel={t('resumeSection.playAria', { title: track.title })}
                        >
                          <Artwork uri={artworkUrl(track, 64)} size={40} className="rounded-sm" />
                          <View className="flex-1 gap-0.5 min-w-0">
                            <Text className="text-t1 text-ll font-medium truncate" numberOfLines={1}>
                              {track.title}
                            </Text>
                            <Text className="text-t3 text-ls truncate" numberOfLines={1}>
                              {track.artist}
                            </Text>
                          </View>
                        </Pressable>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              {/* AI picks from the listening history; renders nothing until there are some */}
              <YouMayLike exclude={[...recentTracks, ...favouriteTracks]} />

              {/* Haven't played in a while shelf */}
              {notPlayedPending && (
                <View className="gap-3" accessibilityLabel={t('loading')}>
                  <SkeletonBlock width={180} height={20} />
                  <View className="flex-row gap-3">
                    {[0, 1].map((i) => (
                      <View key={i} className="w-[132px]">
                        <SkeletonBlock width={132} height={132} className="rounded-md mb-2.5" />
                        <SkeletonBlock width="70%" height={12} className="mb-1" />
                        <SkeletonBlock width="50%" height={11} />
                      </View>
                    ))}
                  </View>
                </View>
              )}
              {notPlayedTracks.length > 0 && (
                <View className="gap-3">
                  <Text className="text-h2 font-semibold text-t1">{t('notPlayedInAWhile')}</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    className="-mx-5"
                    contentContainerStyle={{ gap: 12, paddingHorizontal: 20 }}
                  >
                    {notPlayedTracks.map((item) => (
                      <View key={item.id} className="w-[132px]">
                        <Pressable
                          onPress={() =>
                            playTrack(item, notPlayedTracks, {
                              kind: 'Home',
                              name: t('notPlayedInAWhile'),
                              nameKey: 'home:notPlayedInAWhile',
                            })
                          }
                          accessibilityRole="button"
                          accessibilityLabel={t('resumeSection.playAria', { title: item.title })}
                        >
                          <Artwork uri={artworkUrl(item, 300)} size={132} rings className="rounded-md mb-2.5" />
                          <Text className="text-t1 text-tm font-medium truncate" numberOfLines={1}>
                            {item.title}
                          </Text>
                          <Text className="text-t2 text-bs truncate" numberOfLines={1}>
                            {item.artist}
                          </Text>
                        </Pressable>
                      </View>
                    ))}
                  </ScrollView>
                </View>
              )}

              {/* Favourites shelf */}
              {favouritesPending && (
                <View className="gap-3" accessibilityLabel={t('loading')}>
                  <SkeletonBlock width={150} height={20} />
                  <View className="flex-row gap-3">
                    {[0, 1].map((i) => (
                      <View key={i} className="w-[132px]">
                        <SkeletonBlock width={132} height={132} className="rounded-md mb-2.5" />
                        <SkeletonBlock width="70%" height={12} className="mb-1" />
                        <SkeletonBlock width="50%" height={11} />
                      </View>
                    ))}
                  </View>
                </View>
              )}
              {favouriteTracks.length > 0 && (
                <View className="gap-3">
                  <View className="flex-row items-baseline justify-between">
                    <Text className="text-h2 font-semibold text-t1">{t('yourFavourites')}</Text>
                    <Pressable
                      onPress={() => navigation.navigate('TrackList', { kind: 'liked' })}
                      className="flex-row items-center gap-0.5 min-h-[48px] justify-center"
                      hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
                      accessibilityRole="button"
                      accessibilityLabel={t('seeAllFavourites')}
                    >
                      <Text className="text-t2 text-ll">{t('all')}</Text>
                      <Icon name="chevron-right" size={14} color={colors.t2} />
                    </Pressable>
                  </View>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    className="-mx-5"
                    contentContainerStyle={{ gap: 12, paddingHorizontal: 20 }}
                  >
                    {favouriteTracks.slice(0, 10).map((item) => (
                      <View key={item.id} className="w-[132px]">
                        <Pressable
                          onPress={() =>
                            playTrack(item, favouriteTracks, {
                              kind: 'Library',
                              name: t('yourFavourites'),
                              nameKey: 'home:yourFavourites',
                            })
                          }
                          accessibilityRole="button"
                          accessibilityLabel={t('resumeSection.playAria', { title: item.title })}
                        >
                          <Artwork uri={artworkUrl(item, 300)} size={132} rings className="rounded-md mb-2.5" />
                          <Text className="text-t1 text-tm font-medium truncate" numberOfLines={1}>
                            {item.title}
                          </Text>
                          <Text className="text-t2 text-bs truncate" numberOfLines={1}>
                            {item.artist}
                          </Text>
                        </Pressable>
                      </View>
                    ))}
                  </ScrollView>
                </View>
              )}

              {/* Trending now */}
              <View className="gap-3">
                <View className="flex-row items-baseline justify-between">
                  <Text className="text-h2 font-semibold text-t1">{t('trendingNow')}</Text>
                  <Pressable
                    onPress={() => navigation.navigate('Search')}
                    className="flex-row items-center gap-0.5 min-h-[48px] justify-center px-2"
                    hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
                    accessibilityRole="button"
                    accessibilityLabel={t('seeAllTrending')}
                  >
                    <Text className="text-t2 text-ll">{t('all')}</Text>
                    <Icon name="chevron-right" size={14} color={colors.t2} />
                  </Pressable>
                </View>
                <View className="-mx-2.5 gap-0.5">
                  {trendingTracks.length === 0 ? (
                    <StateView
                      loading={trending.loading}
                      variant="rows"
                      error={trending.error}
                      onRetry={refresh}
                      empty={t('nothingTrending')}
                      emptyIcon="trending"
                    />
                  ) : (
                    trendingTracks.slice(0, 8).map((item, index) => (
                      <SongRow
                        key={item.id}
                        track={item}
                        index={index}
                        showIndex
                        isActive={currentTrack?.id === item.id}
                        onPress={() =>
                          playTrack(item, trendingTracks, {
                            kind: 'Home',
                            name: t('trendingNow'),
                            nameKey: 'home:trendingNow',
                          })
                        }
                      />
                    ))
                  )}
                </View>
              </View>
            </>
          ) : (
            /* OFFLINE MODE (M02) */
            <>
              {/* You're offline banner */}
              <View className="flex-row items-center gap-2.5 p-2.5 px-3.5 bg-goldbg border border-goldbg2 rounded-md">
                <Icon name="wifi-off" size={18} color={colors.goldtx} />
                <View className="flex-1 gap-0.5">
                  <Text className="text-ll font-semibold text-goldtx">{t('offline')}</Text>
                  <Text className="text-t2 text-bs">
                    {offlineTracks.length
                      ? t('downloadedOnPhone', { count: offlineTracks.length })
                      : cachedTracks.length
                        ? t('recentStreamsCanPlay')
                        : t('noMusicStored')}
                  </Text>
                </View>
              </View>

              {/* M02: pick up the song that was playing, when it is on this phone */}
              {currentTrack &&
                (offlineTracks.some((track) => track.id === currentTrack.id) ||
                  cachedTracks.some((track) => track.id === currentTrack.id)) && (
                  <Pressable
                    onPress={() => setIsPlaying(!isPlaying)}
                    className="bg-s1 border border-ln rounded-lg p-3 flex-row items-center gap-3.5"
                    style={hard.card}
                    accessibilityRole="button"
                    accessibilityLabel={
                      isPlaying
                        ? t('resumeSection.pauseAria', { title: currentTrack.title })
                        : t('resumeSection.resumeAria', { title: currentTrack.title })
                    }
                  >
                    <Artwork uri={artworkUrl(currentTrack, 140)} size={68} rings className="rounded-sm" />
                    <View className="flex-1 gap-1.5 justify-center min-w-0">
                      <Text className="text-t3 text-ov uppercase">{t('resumeSection.resume')}</Text>
                      <Text className="text-t1 text-tm font-medium" numberOfLines={1}>
                        {currentTrack.title}
                      </Text>
                      <ResumeProgress gold showTime />
                    </View>
                    <View
                      className="w-[52px] h-[52px] rounded-full items-center justify-center bg-gold border-btn border-ln shadow-glow-gold flex-none"
                      style={hard.play}
                    >
                      <Icon name={isPlaying ? 'pause' : 'play'} size={22} color={colors.goldink} />
                    </View>
                  </Pressable>
                )}

              {offlineTracks.length > 0 && (
                <View className="gap-3">
                  <Text className="text-h2 font-semibold text-t1">{t('onThisPhone')}</Text>
                  <View className="-mx-2.5">
                    {offlineTracks.map((item, index) => (
                      <SongRow
                        key={item.id}
                        track={item}
                        index={index}
                        isActive={currentTrack?.id === item.id}
                        onPress={() =>
                          playTrack(item, offlineTracks, {
                            kind: 'This phone',
                            name: t('downloadedSongs'),
                            nameKey: 'home:downloadedSongs',
                          })
                        }
                      />
                    ))}
                  </View>
                </View>
              )}

              {/* Streamed songs the stream cache holds whole, while it keeps them */}
              {cachedTracks.length > 0 && (
                <View className="gap-3">
                  <View className="gap-0.5">
                    <Text className="text-h2 font-semibold text-t1">{t('savedWhileStreaming')}</Text>
                    <Text className="text-t3 text-bs">{t('savedWhileStreamingDesc')}</Text>
                  </View>
                  <View className="-mx-2.5">
                    {cachedTracks.map((item, index) => (
                      <SongRow
                        key={item.id}
                        track={item}
                        index={index}
                        isActive={currentTrack?.id === item.id}
                        onPress={() =>
                          playTrack(item, cachedTracks, {
                            kind: 'This phone',
                            name: t('savedWhileStreaming'),
                            nameKey: 'home:savedWhileStreaming',
                          })
                        }
                      />
                    ))}
                  </View>
                </View>
              )}

              {playableOffline === 0 && <StateView empty={t('offlineEmpty')} emptyIcon="music-note" />}
            </>
          )}
        </View>
      </ScrollView>
    </Screen>
  );
};

/**
 * A resume card's progress bar and time. It follows the position by itself, so the rest of Home
 * doesn't redraw on every position update while a song plays.
 */
const ResumeProgress = ({
  gold = false,
  showTime,
  fallback,
}: {
  gold?: boolean;
  showTime: boolean;
  fallback?: string;
}) => {
  const positionMs = usePlayerStore((state) => state.positionMs);
  const durationMs = usePlayerStore((state) => state.durationMs);
  const hasTrack = usePlayerStore((state) => !!state.currentTrack);
  const progress = hasTrack && durationMs ? Math.min(1, positionMs / durationMs) : 0;
  const label = fallback !== undefined && !(showTime && durationMs) ? fallback : formatDuration(positionMs);
  return (
    <View className="flex-row items-center gap-2">
      <View className="flex-1 h-1 bg-ln2 rounded-full justify-center">
        <View
          className={gold ? 'h-full bg-gold rounded-full' : 'h-full bg-acc rounded-full'}
          style={{ width: `${progress * 100}%` }}
        />
        {/* The design's .track knob: a 12px white dot on the playhead. */}
        <View
          className="absolute w-3 h-3 -ml-1.5 rounded-full bg-t1 shadow-e1"
          style={{ left: `${progress * 100}%` }}
        />
      </View>
      <Text className="text-t3 text-mono-s font-mono">{label}</Text>
    </View>
  );
};
