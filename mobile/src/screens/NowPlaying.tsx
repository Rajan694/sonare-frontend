import React, { useEffect } from 'react';
import { View, ActivityIndicator, StyleSheet, useWindowDimensions, type ViewStyle } from 'react-native';
import { Text } from '../components/ui/Text';
import { Pressable } from '../components/ui/Pressable';
import { Screen } from '../components/layout/Screen';
import { Header } from '../components/layout/Header';
import { Artwork } from '../components/music/Artwork';
import { Ambient } from '../components/music/Ambient';
import { IconButton } from '../components/ui/IconButton';
import { Button } from '../components/ui/Button';
import { useModeStore } from '../store/mode';
import { usePlayerStore } from '../store/player';
import { toggleFavouriteOrSay, useLibraryStore } from '../store/library';
import { useTrackMenuStore } from '../store/trackMenu';
import { useLyricsAvailabilityStore } from '../store/lyricsAvailability';
import { useDevicePrefsStore } from '../store/devicePrefs';
import { artworkUrl } from '../data/config';
import type { Track } from '../data/types';
import { requireAccount } from '../data/accountGate';
import { useNavigation } from '@react-navigation/native';
import { formatDuration, playingFromKind } from '../lib/format';
import { playingFromName } from '../i18n';
import { useTranslation } from 'react-i18next';
import { cn } from '../lib/cn';
import { Waveform } from '../components/music/Waveform';
import { GestureDetector, ScrollView, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  runOnJS,
} from 'react-native-reanimated';
import { NowPlayingSheet, useNowPlayingSheet } from '../components/music/NowPlayingSheet';
import { springs } from '../lib/motion';
import Icon from '../components/ui/Icon';
import { TrackDownloadButton } from '../components/music/TrackDownloadButton';
import { useDownloadsStore } from '../store/downloads';
import { useStreamCacheStore } from '../store/streamCache';
import { useWaveform } from '../store/waveforms';
import { openInCurrentTab } from '../navigation/openInCurrentTab';
import { useTrackArtwork } from '../store/deviceArt';
import { useArtColor } from '../hooks/useArtColor';
import { tap as tapHaptic } from '../lib/haptics';
import { seekTarget } from '../../../shared/player/seek';
import { useThemeColors, useHardShadows } from '../theme';

// How many queue entries after the current one appear below Now Playing.
const UP_NEXT_COUNT = 10;
const SWIPE_THRESHOLD = 50;
/** Cover sizes (the design's) that fit a phone's height sideways, largest first. */
const LANDSCAPE_ART_SIZES = [240, 200, 160, 132, 124] as const;

export const NowPlayingScreen = () => {
  const sheet = useNowPlayingSheet();
  const hasTrack = usePlayerStore((state) => !!state.currentTrack);
  return (
    <NowPlayingSheet sheet={sheet}>
      {hasTrack ? (
        <Screen scrollable={false} className="bg-bg" statusBar="transparent">
          <NowPlayingBody sheet={sheet} />
        </Screen>
      ) : (
        <NothingPlaying />
      )}
    </NowPlayingSheet>
  );
};

const NothingPlaying = () => {
  const { t } = useTranslation('player');
  const navigation = useNavigation<any>();
  const colors = useThemeColors();
  return (
    <Screen>
      <Header
        title={t('nowPlaying.title')}
        left={
          <IconButton
            icon={<Icon name="chevron-down" size={20} color={colors.t1} />}
            onPress={() => navigation.goBack()}
            accessibilityLabel={t('nowPlaying.closeNowPlaying')}
          />
        }
      />
      <View className="flex-1 items-center justify-center">
        <Text className="text-t3 text-bm">{t('nowPlaying.nothingPlaying.title')}</Text>
      </View>
    </Screen>
  );
};

type SheetParts = Pick<ReturnType<typeof useNowPlayingSheet>, 'onHeaderLayout' | 'scrollProps' | 'settled'>;

/**
 * Everything inside Now Playing's sheet. The stand-in under the tabs (`standIn`) draws the same
 * thing ahead of time, so the sheet a swipe brings up matches the screen that replaces it. It
 * looks the same but doesn't scroll or take touches, and leaves the lyrics check to the screen.
 */
export const NowPlayingBody = ({ sheet, standIn = false }: { sheet?: SheetParts; standIn?: boolean }) => {
  const { t } = useTranslation(['player', 'library', 'common']);
  const reduceMotion = useReducedMotion();
  const mode = useModeStore((state) => state.mode);
  const currentTrack = usePlayerStore((state) => state.currentTrack);
  const isPlaying = usePlayerStore((state) => state.isPlaying);
  const setIsPlaying = usePlayerStore((state) => state.setIsPlaying);
  const shuffle = usePlayerStore((state) => state.shuffle);
  const toggleShuffle = usePlayerStore((state) => state.toggleShuffle);
  const repeat = usePlayerStore((state) => state.repeat);
  const cycleRepeat = usePlayerStore((state) => state.cycleRepeat);
  const playPrevious = usePlayerStore((state) => state.playPrevious);
  const playNext = usePlayerStore((state) => state.playNext);
  const queue = usePlayerStore((state) => state.queue);
  const index = usePlayerStore((state) => state.index);
  const playAt = usePlayerStore((state) => state.playAt);
  const buffering = usePlayerStore((state) => state.buffering);
  const error = usePlayerStore((state) => state.error);
  const seekTo = usePlayerStore((state) => state.seekTo);
  const favourite = useLibraryStore((state) => !!currentTrack && !!state.favouriteIds[currentTrack.id]);
  const playingFrom = usePlayerStore((state) => state.playingFrom);
  // A finished download plays from the phone too.
  const onDevice = useDownloadsStore(
    (state) =>
      currentTrack?.source === 'local' ||
      (!!currentTrack && state.items[currentTrack.id]?.status === 'done' && !state.items[currentTrack.id]?.missing),
  );
  // Offline, a streamed song can only be playing because the stream cache holds it whole.
  const savedStream = useStreamCacheStore(
    (state) => mode === 'offline' && !onDevice && !!currentTrack && !!state.complete[currentTrack.id],
  );
  const fromPhone = onDevice || savedStream;
  // Rewind and fast-forward (Settings → Playback) make the row seven buttons wide, so the
  // buttons around Play get a little smaller to fit a narrow phone.
  const seekStep = useDevicePrefsStore((state) => state.seekStep);
  const sideSize = seekStep ? 40 : 44;
  const seekBy = (seconds: number) => {
    const now = usePlayerStore.getState();
    seekTo(seekTarget(now.positionMs, seconds * 1000, now.durationMs || now.currentTrack?.durationMs || 0));
  };

  // Ask once per song whether its lyrics can be found, so a miss shows a disabled Lyrics button.
  const lyricsScript = useDevicePrefsStore((state) => state.lyricsScript);
  const lyricsStatus = useLyricsAvailabilityStore((state) =>
    currentTrack ? state.status[currentTrack.id] : undefined,
  );
  const lyricsUnavailable = lyricsStatus === 'unavailable';
  useEffect(() => {
    if (currentTrack && !standIn) useLyricsAvailabilityStore.getState().check(currentTrack, lyricsScript);
  }, [currentTrack, lyricsScript, standIn]);

  // The next few queue entries after the one playing; tapping one jumps to it.
  const upNext = index >= 0 ? queue.slice(index + 1, index + 1 + UP_NEXT_COUNT) : [];

  const navigation = useNavigation<any>();
  // The extra utility buttons need room on shorter phones.
  const { width, height } = useWindowDimensions();
  // A phone turned sideways: the cover on the left, everything else beside it.
  const landscape = width > height;
  const artSize = landscape
    ? (LANDSCAPE_ART_SIZES.find((size) => size <= Math.min(height - 140, Math.round(width * 0.4))) ?? 124)
    : width - 44 >= 314 && height >= 780
      ? 314
      : width - 44 >= 240 && height >= 640
        ? 240
        : 200;

  const translateX = useSharedValue(0);

  // Swipe the cover sideways to skip (on the UI thread); up and down moves are the sheet's.
  const skipPan = usePanGesture({
    activeOffsetX: [-15, 15],
    failOffsetY: [-12, 12],
    onUpdate: (e) => {
      translateX.value = e.translationX;
    },
    onDeactivate: (e) => {
      if (!e.canceled && e.translationX > SWIPE_THRESHOLD) {
        runOnJS(tapHaptic)();
        translateX.value = withSpring(400, springs.fling, () => {
          runOnJS(playPrevious)();
          translateX.value = 0;
        });
      } else if (!e.canceled && e.translationX < -SWIPE_THRESHOLD) {
        runOnJS(tapHaptic)();
        translateX.value = withSpring(-400, springs.fling, () => {
          runOnJS(playNext)();
          translateX.value = 0;
        });
      } else {
        translateX.value = withSpring(0, springs.snapBack);
      }
    },
  });

  const artworkStyle = useAnimatedStyle(() => {
    return {
      transform: [{ translateX: translateX.value }],
    };
  });

  const AnimatedViewComponent = Animated.View as any;

  const artUri = useTrackArtwork(currentTrack, 640);
  const artColor = useArtColor(artUri);
  const colors = useThemeColors();
  const hard = useHardShadows();

  if (!currentTrack) return null;

  const isGold = mode === 'offline' || currentTrack.source === 'local';
  // Where the queue came from; a song's own album when it was started from elsewhere.
  const eyebrow = playingFrom ?? (currentTrack.album ? { kind: 'Album', name: currentTrack.album } : null);

  // Large artwork matching M09 (~306px); swipe it to skip.
  const artPlace = landscape ? undefined : 'self-center mt-3 mb-[26px]';
  const cover = (
    <View className="relative" style={hard.cover}>
      <Artwork
        uri={artUri}
        fallbackUri={currentTrack.source === 'local' ? undefined : artworkUrl(currentTrack, 300)}
        size={artSize}
        rings
        className="rounded-xl shadow-e4"
        sharedTransitionTag={reduceMotion || standIn ? undefined : `artwork-${currentTrack.id}`}
      />
    </View>
  );
  const artwork = standIn ? (
    <View className={artPlace}>{cover}</View>
  ) : (
    <GestureDetector gesture={skipPan}>
      <AnimatedViewComponent style={artworkStyle} className={artPlace}>
        {cover}
      </AnimatedViewComponent>
    </GestureDetector>
  );
  const details = (
    <>
      <View className="gap-2.5">
        {/* Title and Heart */}
        <View className="flex-row items-center justify-between gap-3">
          <View className="flex-1 gap-1 min-w-0">
            <Text className="text-h1 font-semibold text-t1 truncate" numberOfLines={1}>
              {currentTrack.title}
            </Text>
            <Text
              className="text-tm text-t2 font-medium truncate"
              numberOfLines={1}
              onPress={() => {
                const aid = currentTrack.artistId;
                if (!aid || String(aid).startsWith('local:')) return;
                navigation.goBack();
                openInCurrentTab('Artist', { id: aid });
              }}
              accessibilityRole={
                currentTrack.artistId && !String(currentTrack.artistId).startsWith('local:') ? 'link' : undefined
              }
            >
              {currentTrack.artist}
            </Text>
          </View>
          <IconButton
            icon={
              <Icon
                name={favourite ? 'heart-filled' : 'heart'}
                size={23}
                color={favourite ? (isGold ? colors.goldtx : colors.acc) : colors.t2}
              />
            }
            size={44}
            onPress={() => requireAccount(t('library:account.saveSongs'), () => toggleFavouriteOrSay(currentTrack))}
            accessibilityLabel={favourite ? t('nowPlaying.removeFromFavourites') : t('nowPlaying.addToFavourites')}
          />
          <IconButton
            icon={<Icon name="plus" size={23} color={colors.t2} />}
            size={44}
            onPress={() =>
              requireAccount(t('library:account.createPlaylists'), () =>
                useTrackMenuStore.getState().open(currentTrack, { view: 'playlists' }),
              )
            }
            accessibilityLabel={t('nowPlaying.addToPlaylist')}
          />
          <TrackDownloadButton track={currentTrack} />
        </View>

        {/* Badges line: Source pill + Codec */}
        <View className="flex-row items-center gap-2">
          <View
            className={cn(
              'flex-row items-center gap-1.5 h-6 px-[9px] rounded-full',
              fromPhone ? 'bg-goldbg' : 'bg-accbg',
            )}
          >
            <Icon name={fromPhone ? 'smartphone' : 'cloud'} size={13} color={fromPhone ? colors.goldtx : colors.acc} />
            <Text className={cn('text-ls', fromPhone ? 'text-goldtx' : 'text-acc')}>
              {onDevice
                ? t('nowPlaying.onThisDevice')
                : savedStream
                  ? t('nowPlaying.savedWhileStreaming')
                  : t('nowPlaying.needsInternet')}
            </Text>
          </View>
          {currentTrack.codec && (
            <Text className="text-mono-s font-mono text-t3">
              {[
                currentTrack.codec,
                currentTrack.bitrateKbps ? `${currentTrack.bitrateKbps} kbps` : null,
                currentTrack.bitDepth ? `${currentTrack.bitDepth}-bit` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          )}
          {error && (
            <View className="flex-row items-center gap-2 ml-2 flex-1 min-w-0">
              <Text className="text-red text-bs flex-1 truncate">{error}</Text>
              <Button
                variant="outline"
                size="sm"
                onPress={() => usePlayerStore.getState().retry()}
                accessibilityLabel={t('common:actions.retry')}
              >
                {t('common:actions.retry')}
              </Button>
            </View>
          )}
        </View>

        {/* Waveform Seek Rail */}
        <SeekRail track={currentTrack} gold={isGold} coarse={standIn} />

        {/* Transport Controls */}
        <View className="flex-row items-center justify-between mt-1 px-1">
          <IconButton
            icon={<Icon name="shuffle" size={21} color={shuffle ? (isGold ? colors.goldtx : colors.acc) : colors.t2} />}
            size={sideSize}
            onPress={toggleShuffle}
            accessibilityLabel={t('nowPlaying.toggleShuffle')}
          />

          <IconButton
            icon={<Icon name="skip-back" size={26} color={colors.t1} />}
            size={sideSize}
            onPress={playPrevious}
            accessibilityLabel={t('nowPlaying.previousTrack')}
          />

          {seekStep > 0 && (
            <IconButton
              icon={<Icon name="rewind" size={24} color={colors.t1} />}
              size={40}
              onPress={() => seekBy(-seekStep)}
              accessibilityLabel={t('seekButton.back', { seekStep })}
            />
          )}

          <Pressable
            onPress={() => setIsPlaying(!isPlaying)}
            accessibilityRole="button"
            accessibilityLabel={isPlaying ? t('nowPlaying.pause') : t('nowPlaying.play')}
            className={cn(
              'w-16 h-16 rounded-full items-center justify-center',
              'border-btn border-ln',
              isGold ? 'bg-gold shadow-glow-gold' : 'bg-acc shadow-glow-acc',
            )}
            style={hard.play}
          >
            {buffering && isPlaying ? (
              <ActivityIndicator color={colors.accink} />
            ) : (
              <Icon name={isPlaying ? 'pause' : 'play'} size={27} color={colors.accink} />
            )}
          </Pressable>

          {seekStep > 0 && (
            <IconButton
              icon={<Icon name="fast-forward" size={24} color={colors.t1} />}
              size={40}
              onPress={() => seekBy(seekStep)}
              accessibilityLabel={t('seekButton.forward', { seekStep })}
            />
          )}

          <IconButton
            icon={<Icon name="skip-forward" size={26} color={colors.t1} />}
            size={sideSize}
            onPress={playNext}
            accessibilityLabel={t('nowPlaying.nextTrack')}
          />

          <IconButton
            icon={
              <Icon
                name={repeat === 'one' ? 'repeat-one' : 'repeat'}
                size={21}
                color={repeat !== 'off' ? (isGold ? colors.goldtx : colors.acc) : colors.t2}
              />
            }
            size={sideSize}
            onPress={cycleRepeat}
            accessibilityLabel={
              repeat === 'off'
                ? t('nowPlaying.repeatOff')
                : repeat === 'all'
                  ? t('nowPlaying.repeatAll')
                  : t('nowPlaying.repeatOne')
            }
          />
        </View>

        {/* Bottom Utility Row */}
        <View className="flex-row items-center justify-between mt-2">
          <IconButton
            icon={<Icon name="lyrics" size={21} color={lyricsUnavailable ? colors.t4 : colors.t2} />}
            size={44}
            onPress={() => navigation.navigate('Lyrics')}
            accessibilityLabel={lyricsUnavailable ? t('nowPlaying.lyricsUnavailable') : t('lyrics.title')}
            disabled={lyricsUnavailable}
          />
          <IconButton
            icon={<Icon name="equalizer" size={21} color={colors.t2} />}
            size={44}
            onPress={() => navigation.navigate('Equalizer')}
            accessibilityLabel={t('nowPlaying.equalizer')}
          />
          <IconButton
            icon={<Icon name="queue" size={21} color={colors.t2} />}
            size={44}
            onPress={() => navigation.navigate('Queue')}
            accessibilityLabel={t('queuePanel.title')}
          />
        </View>
      </View>

      {/* Up next: the queue entries after this one; hidden when nothing comes next. The screen
          waits until its sheet is open, so the frames that bring it up have less to draw; the
          stand-in, drawn ahead of time, shows it on the way up so it doesn't pop in at handover. */}
      {(standIn || sheet?.settled) && upNext.length > 0 && (
        <View className="gap-1 mt-4 pt-3 border-t border-ln">
          <View className="flex-row items-center justify-between">
            <Text className="text-ov font-semibold text-t3 uppercase">{t('nowPlaying.upNextTitle')}</Text>
            <Pressable
              onPress={() => navigation.navigate('Queue')}
              accessibilityRole="button"
              accessibilityLabel={t('nowPlaying.openQueue')}
            >
              <Text className="text-t2 text-ll">{t('nowPlaying.openQueue')}</Text>
            </Pressable>
          </View>
          <View className="gap-0.5 mt-1">
            {upNext.map((track, i) => (
              <UpNextRow key={`${track.id}:${i}`} track={track} onPress={() => playAt(index + 1 + i)} />
            ))}
          </View>
        </View>
      )}
    </>
  );

  // The details scroll; the stand-in's only need to sit in the same place.
  const scroller = (style: ViewStyle, contentStyle: ViewStyle, children: React.ReactNode) =>
    standIn ? (
      <View style={[style, styles.clip]}>
        <View style={contentStyle}>{children}</View>
      </View>
    ) : (
      <ScrollView
        {...sheet?.scrollProps}
        style={style}
        contentContainerStyle={contentStyle}
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
    );

  return (
    <>
      <Ambient uri={artUri} color={artColor} />
      <View onLayout={sheet?.onHeaderLayout}>
        <Header
          left={
            <IconButton
              icon={<Icon name="chevron-down" size={22} color={colors.t1} />}
              onPress={() => navigation.goBack()}
              accessibilityLabel={t('nowPlaying.closeNowPlaying')}
            />
          }
          title={
            eyebrow ? (
              <View className="items-center">
                <Text className="text-[11px] font-semibold tracking-[0.9px] text-t3 uppercase">
                  {t('nowPlaying.playingFrom', { kind: playingFromKind(eyebrow.kind) })}
                </Text>
                <Text className="text-ll font-semibold text-t1 truncate max-w-[200px]" numberOfLines={1}>
                  {playingFromName(eyebrow)}
                </Text>
              </View>
            ) : undefined
          }
          right={
            <IconButton
              icon={<Icon name="more" size={20} color={colors.t1} />}
              onPress={() => useTrackMenuStore.getState().open(currentTrack)}
              accessibilityLabel={t('common:card.moreOptions')}
            />
          }
        />
      </View>
      {landscape ? (
        <View className="flex-1 flex-row items-center gap-6 px-[22px]">
          {artwork}
          {scroller(styles.sideScroll, styles.sideScrollContent, details)}
        </View>
      ) : (
        scroller(
          styles.scroll,
          styles.scrollContent,
          <>
            {artwork}
            {details}
          </>,
        )
      )}
    </>
  );
};

/**
 * The waveform and the times under it. The only part of Now Playing that follows the position,
 * so the twice-a-second position updates redraw this alone, not the whole screen.
 */
const SeekRail = ({ track, gold, coarse }: { track: Track; gold: boolean; coarse?: boolean }) => {
  const wave = useWaveform(track, 76);
  // The stand-in, mostly out of sight, follows whole seconds: the times read the same, and it
  // redraws half as often.
  const positionMs = usePlayerStore((state) =>
    coarse ? Math.floor(state.positionMs / 1000) * 1000 : state.positionMs,
  );
  const durationMs = usePlayerStore((state) => state.durationMs);
  const seekTo = usePlayerStore((state) => state.seekTo);
  const progress = durationMs ? Math.min(1, positionMs / durationMs) : 0;
  const remainingMs = durationMs ? Math.max(0, durationMs - positionMs) : 0;
  return (
    <View className="gap-1 mt-1">
      <View className="w-full h-[34px] justify-center">
        <Waveform
          trackId={track.id}
          progress={progress}
          mode={gold ? 'offline' : 'online'}
          peaks={wave?.peaks}
          real={wave?.real}
          onSeek={durationMs ? (f) => seekTo(Math.round(f * durationMs)) : undefined}
        />
      </View>

      <View className="flex-row justify-between">
        <Text className="text-mono-s font-mono text-t2">{formatDuration(positionMs)}</Text>
        <Text className="text-mono-s font-mono text-t3">
          {durationMs ? `-${formatDuration(remainingMs)}` : formatDuration(track.durationMs || 0)}
        </Text>
      </View>
    </View>
  );
};

/** A compact queue row shown under Now Playing; uses useTrackArtwork for local/download covers. */
const UpNextRow = ({ track, onPress }: { track: Track; onPress: () => void }) => {
  const { t } = useTranslation('player');
  const artUri = useTrackArtwork(track, 64);
  return (
    <Pressable
      onPress={onPress}
      className="flex-row items-center gap-3 py-1.5 rounded-md"
      accessibilityRole="button"
      accessibilityLabel={t('nowPlaying.playTrackBy', { title: track.title, artist: track.artist })}
    >
      <Artwork uri={artUri} size={40} className="rounded-sm" />
      <View className="flex-1 min-w-0 gap-0.5">
        <Text numberOfLines={1} className="text-tm font-medium text-t1">
          {track.title}
        </Text>
        <Text numberOfLines={1} className="text-t2 text-bs">
          {track.artist}
        </Text>
      </View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 22, paddingTop: 4, paddingBottom: 22 },
  sideScroll: { flex: 1, alignSelf: 'stretch' },
  sideScrollContent: { paddingTop: 4, paddingBottom: 22 },
  clip: { overflow: 'hidden' },
});
