import React, { useEffect, useState } from 'react';
import { View, FlatList, Pressable, RefreshControl } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../components/ui/Text';
import { useNavigation } from '@react-navigation/native';
import { Screen } from '../components/layout/Screen';
import { Header } from '../components/layout/Header';
import { Artwork } from '../components/music/Artwork';
import { Ambient } from '../components/music/Ambient';
import { SourceGlyph } from '../components/music/SourceGlyph';
import { DragHandle } from '../components/music/DragHandle';
import { useRowDrag } from '../hooks/useRowDrag';
import { IconButton } from '../components/ui/IconButton';
import { Button } from '../components/ui/Button';
import { useModeStore } from '../store/mode';
import { localUriFor, useDownloadsStore } from '../store/downloads';
import { useStreamCacheStore } from '../store/streamCache';
import { useDevicePrefsStore } from '../store/devicePrefs';
import { showSnackbar } from '../store/snackbar';
import { Switch } from '../components/ui/Switch';
import { usePlayerStore } from '../store/player';
import { requireAccount } from '../data/accountGate';
import { AnimatedView } from '../lib/motion';
import { saveQueueAsPlaylist } from '../lib/saveQueueAsPlaylist';
import { formatDuration, roughDuration, songCount } from '../lib/format';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n';
import { useTrackArtwork } from '../store/deviceArt';
import { useArtColor } from '../hooks/useArtColor';
import { cn } from '../lib/cn';
import { nextQueuePlaylistName } from '../../../shared/player/playlistNames';
import { isAutoplayAdded } from '../../../shared/player/queue';
import { upcomingMs } from '../../../shared/player/queueTime';
import type { Track } from '../data/types';
import Icon from '../components/ui/Icon';
import { useTheme, useThemeColors, useHardShadows } from '../theme';
import { GlassBlur, GLASS_BAR_TINT } from '../theme/GlassBlur';

export const QueueScreen = () => {
  const hard = useHardShadows();
  const navigation = useNavigation<any>();
  const mode = useModeStore((state) => state.mode);
  const currentTrack = usePlayerStore((state) => state.currentTrack);
  const { t } = useTranslation(['player', 'library', 'settings', 'common']);
  const queue = usePlayerStore((state) => state.queue);
  // The playing entry's position: the same song can be in the queue twice.
  const currentIndex = usePlayerStore((state) => state.index);
  const playId = usePlayerStore((state) => state.playId);
  const playAt = usePlayerStore((state) => state.playAt);
  const setQueue = usePlayerStore((state) => state.setQueue);
  const shuffle = usePlayerStore((state) => state.shuffle);
  const toggleShuffle = usePlayerStore((state) => state.toggleShuffle);
  const repeat = usePlayerStore((state) => state.repeat);
  const cycleRepeat = usePlayerStore((state) => state.cycleRepeat);
  const isPlaying = usePlayerStore((state) => state.isPlaying);
  const setIsPlaying = usePlayerStore((state) => state.setIsPlaying);
  // Streamed songs the phone saved whole, by track id: they play offline too.
  const savedStreams = useStreamCacheStore((state) => state.complete);
  const insets = useSafeAreaInsets();
  const autoplayOn = useDevicePrefsStore((st) => st.autoplaySimilar);
  const setAutoplayOn = useDevicePrefsStore((st) => st.setAutoplaySimilar);
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = () => {
    setRefreshing(true);
    useDownloadsStore
      .getState()
      .checkFiles()
      .finally(() => setRefreshing(false));
  };
  // A drag on a row turns the list's own scrolling off, so the drag can't scroll it.
  const [dragging, setDragging] = useState(false);
  const colors = useThemeColors();
  // Glass frosts the footer: s1 alone is a 7% white wash the rows show through.
  const glass = useTheme().id === 'glass';

  const artUri = useTrackArtwork(currentTrack, 140);
  const artColor = useArtColor(artUri);

  // How many played songs are shown stays the same while a song plays: when the rest of a
  // reopened list joins in front of it, rows appearing there would push the buttons down.
  const playedNow = Math.min(PLAYED_COUNT, currentIndex);
  const [played, setPlayed] = useState({ playId, count: playedNow });
  if (played.playId !== playId) setPlayed({ playId, count: playedNow });

  const saveAsPlaylist = () =>
    // Read the queue at run time: after a sign-in detour this runs later than the tap.
    requireAccount(t('queuePanel.requireAccount'), () =>
      saveQueueAsPlaylist(usePlayerStore.getState().queue, (taken) =>
        nextQueuePlaylistName(taken, (n) => t('queuePanel.playlistName', { n })),
      ),
    );

  const recentButton = (
    <IconButton
      icon={<Icon name="clock" size={20} color={colors.t1} />}
      onPress={() => requireAccount(t('recentQueues.requireAccount'), () => navigation.navigate('RecentQueues'))}
      accessibilityLabel={t('recentQueues.title')}
    />
  );

  if (!currentTrack) {
    return (
      <Screen>
        <Header
          title={t('queuePanel.title')}
          left={
            <IconButton
              icon={<Icon name="chevron-down" size={20} color={colors.t1} />}
              onPress={() => navigation.goBack()}
              accessibilityLabel={t('queuePanel.closeQueue')}
            />
          }
          right={recentButton}
        />
        <View className="flex-1 items-center justify-center">
          <Text className="text-t3 text-bm">{t('queuePanel.empty')}</Text>
        </View>
      </Screen>
    );
  }

  const isGold = mode === 'offline' || currentTrack.source === 'local';
  const playedStart = Math.max(0, currentIndex - played.count);
  const playedQueue = queue.slice(playedStart, currentIndex);
  const upcomingQueue = queue.slice(currentIndex + 1);
  const upcomingTime = upcomingMs(queue, currentIndex);
  // Only the exception is counted: songs that would still play with no internet.
  const onPhoneCount = queue.filter(
    (track) => track.source !== 'server' || !!localUriFor(track.id) || !!savedStreams[track.id],
  ).length;

  const footerHeight = 72 + insets.bottom;

  /** Moves the upcoming track at `from` (an index into the whole queue) by `by` rows. */
  const move = (from: number, by: number) => {
    const to = Math.max(currentIndex + 1, Math.min(queue.length - 1, from + by));
    if (to === from) return;
    const next = [...queue];
    const [track] = next.splice(from, 1);
    next.splice(to, 0, track);
    setQueue(next, currentIndex);
  };

  return (
    <Screen scrollable={false} className="bg-bg">
      <Ambient uri={artUri} color={artColor} />
      <Header
        title={<Text className="text-ll font-semibold text-t1">{t('queuePanel.title')}</Text>}
        left={
          <IconButton
            icon={<Icon name="chevron-down" size={22} color={colors.t1} />}
            onPress={() => navigation.goBack()}
            accessibilityLabel={t('queuePanel.closeQueue')}
          />
        }
        right={
          <View className="flex-row">
            {recentButton}
            <IconButton
              icon={<Icon name="more" size={20} color={colors.t1} />}
              onPress={saveAsPlaylist}
              accessibilityLabel={t('queuePanel.saveQueueAria')}
            />
          </View>
        }
      />

      <FlatList
        className="flex-1"
        data={upcomingQueue}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.acc} colors={[colors.acc]} />
        }
        keyExtractor={(item, i) => `${item.id}-${currentIndex + 1 + i}`}
        // Rows are a fixed height, so the list can size and scroll without measuring them.
        getItemLayout={(_, index) => ({ length: ROW_HEIGHT, offset: ROW_HEIGHT * index, index })}
        scrollEnabled={!dragging}
        contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: footerHeight + 24 }}
        ListHeaderComponent={
          <View className="px-2">
            {/* Mode pill, counts, shuffle / repeat */}
            <View className="pb-3 flex-row justify-between items-center">
              <View
                className={cn(
                  'flex-row items-center gap-1.5 px-2.5 rounded-full h-[26px]',
                  isGold ? 'bg-goldbg' : 'bg-accbg',
                )}
              >
                <Icon name={isGold ? 'smartphone' : 'cloud'} size={13} color={isGold ? colors.goldtx : colors.acc} />
                <Text className={cn('text-ls font-semibold uppercase', isGold ? 'text-goldtx' : 'text-acc')}>
                  {mode === 'offline'
                    ? t('queuePanel.offlineMode')
                    : isGold
                      ? t('nowPlaying.onThisDevice')
                      : t('queuePanel.online')}
                </Text>
              </View>
              <Text className="text-t3 text-bs flex-1 ml-2.5" numberOfLines={1}>
                {songCount(queue.length)}
                {onPhoneCount > 0 ? ` · ${t('queuePanel.onPhoneCount', { count: onPhoneCount })}` : ''}
              </Text>
              <View className="flex-row items-center gap-1">
                <IconButton
                  icon={
                    <Icon
                      name="shuffle"
                      size={18}
                      color={shuffle ? (isGold ? colors.goldtx : colors.acc) : colors.t2}
                    />
                  }
                  size={32}
                  onPress={toggleShuffle}
                  accessibilityLabel={t('queuePanel.shuffleQueue')}
                />
                <IconButton
                  icon={
                    <Icon
                      name={repeat === 'one' ? 'repeat-one' : 'repeat'}
                      size={18}
                      color={repeat !== 'off' ? (isGold ? colors.goldtx : colors.acc) : colors.t2}
                    />
                  }
                  size={32}
                  onPress={cycleRepeat}
                  accessibilityLabel={t(`queuePanel.repeatState.${repeat}`)}
                />
              </View>
            </View>

            {/* Previously played: the entries just before the current one (up to PLAYED_COUNT) */}
            {playedQueue.length > 0 && (
              <View className="mb-4">
                <Text className="text-t3 text-ov uppercase mb-2">{t('queuePanel.played')}</Text>
                <View className="gap-0.5">
                  {playedQueue.map((track, i) => (
                    <PlayedRow
                      key={`${track.id}-${playedStart + i}`}
                      track={track}
                      onPress={() => playAt(playedStart + i)}
                    />
                  ))}
                </View>
              </View>
            )}

            {/* Now playing (design M12): the current song with its progress and a pause button */}
            <Text className="text-t3 text-ov uppercase mb-2">{t('queuePanel.nowPlaying')}</Text>
            <View className="-mx-2 flex-row items-center gap-3 p-2 bg-s2 border border-ln2 rounded-md mb-6">
              <Artwork uri={artUri} size={48} className="rounded-sm" />
              <View className="flex-1 gap-1.5 min-w-0">
                <View className="flex-row items-center gap-1.5 min-w-0">
                  <Text className={cn('text-tm shrink', isGold ? 'text-goldtx' : 'text-acc')} numberOfLines={1}>
                    {currentTrack.title}
                  </Text>
                  <SourceGlyph source={sourceOf(currentTrack)} />
                </View>
                <NowPlayingProgress track={currentTrack} gold={isGold} />
              </View>
              <IconButton
                icon={<Icon name={isPlaying ? 'pause' : 'play'} size={18} color={colors.t1} />}
                size={40}
                onPress={() => setIsPlaying(!isPlaying)}
                accessibilityLabel={isPlaying ? t('queuePanel.pause') : t('queuePanel.play')}
              />
            </View>

            {/* Songs Autoplay added are labelled in the list; this says why, and turns it off. */}
            {upcomingQueue.some(isAutoplayAdded) && (
              <View
                className="flex-row items-center gap-3 mb-3 p-3 rounded-md bg-s1 border border-ln"
                style={hard.card}
              >
                <View className="flex-1 gap-0.5">
                  <Text className="text-ll font-semibold text-t1">{t('settings:playback.autoplay')}</Text>
                  <Text className="text-bs text-t3">{t('queuePanel.autoplayHint')}</Text>
                </View>
                <Switch
                  value={autoplayOn}
                  onValueChange={setAutoplayOn}
                  accessibilityLabel={t('settings:playback.autoplay')}
                />
              </View>
            )}

            {/* Next in queue, and how long it runs */}
            <View className="flex-row justify-between items-center mb-2">
              <View className="flex-row items-baseline gap-2 shrink">
                <Text className="text-t3 text-ov uppercase">{t('queuePanel.nextInQueue')}</Text>
                {upcomingQueue.length > 0 && (
                  <Text className="text-t3 text-bs shrink" numberOfLines={1}>
                    {songCount(upcomingQueue.length)}
                    {upcomingTime > 0 ? ` · ${roughDuration(upcomingTime)}` : ''}
                  </Text>
                )}
              </View>
              {upcomingQueue.length > 0 && (
                <Pressable
                  onPress={() => changeQueueWithUndo([currentTrack], t('common:toast.queueCleared'), true)}
                  accessibilityRole="button"
                  hitSlop={12}
                >
                  <Text className={cn('text-ll', isGold ? 'text-goldtx' : 'text-acc')}>
                    {t('queuePanel.clearQueue')}
                  </Text>
                </Pressable>
              )}
            </View>
          </View>
        }
        renderItem={({ item, index }) => {
          const at = currentIndex + 1 + index;
          return (
            <AnimatedView delay={Math.min(index, 12) * 30}>
              <QueueRow
                track={item}
                colors={colors}
                onPress={() => playAt(at)}
                onRemove={() =>
                  changeQueueWithUndo(
                    queue.filter((_, j) => j !== at),
                    t('queuePanel.removedTitle', { title: item.title }),
                  )
                }
                onMove={(by) => move(at, by)}
                onDraggingChange={setDragging}
              />
            </AnimatedView>
          );
        }}
        ListEmptyComponent={<Text className="text-t3 text-bs py-4 px-2">{t('queuePanel.endOfQueue')}</Text>}
      />

      {/* Footer actions, clear of the system navigation bar */}
      <View
        className={cn(
          'absolute bottom-0 left-0 right-0 px-5 pt-4 border-t border-ln flex-row gap-2.5',
          !glass && 'bg-s1',
        )}
        style={{ paddingBottom: insets.bottom + 16 }}
      >
        {glass && <GlassBlur tint={GLASS_BAR_TINT} testID="queue-footer-glass" />}
        <Button
          variant="outline"
          className="flex-1"
          icon={<Icon name="plus" size={16} color={colors.t1} />}
          onPress={saveAsPlaylist}
        >
          {t('queuePanel.saveAsPlaylist')}
        </Button>
        <Button
          variant="outline"
          className="flex-1"
          icon={<Icon name="playlist-add" size={16} color={colors.t1} />}
          onPress={() => navigation.navigate('Tabs', { screen: 'Search' })}
        >
          {t('library:playlist.addSongs')}
        </Button>
      </View>
    </Screen>
  );
};

/**
 * The playing song's progress bar and time left. It follows the position by itself, so the
 * queue list doesn't redraw on every position update.
 */
const NowPlayingProgress = ({ track, gold }: { track: Track; gold: boolean }) => {
  const positionMs = usePlayerStore((state) => state.positionMs);
  const durationMs = usePlayerStore((state) => state.durationMs);
  const progress = durationMs ? Math.min(1, positionMs / durationMs) : 0;
  return (
    <View className="flex-row items-center gap-2.5">
      <View className="flex-1 h-1 bg-ln2 rounded-full justify-center">
        <View
          className={cn('h-full rounded-full', gold ? 'bg-gold' : 'bg-acc')}
          style={{ width: `${progress * 100}%` }}
        />
        <View className="absolute w-3 h-3 -ml-1.5 rounded-full bg-t1" style={{ left: `${progress * 100}%` }} />
      </View>
      <Text className="text-mono-s font-mono text-t3">
        -{formatDuration(Math.max(0, (durationMs || track.durationMs || 0) - positionMs))}
      </Text>
    </View>
  );
};

/** Downloads and phone files play without internet: they get the "on this device" mark. */
const sourceOf = (track: Track): 'local' | 'server' =>
  track.source !== 'server' || localUriFor(track.id) ? 'local' : 'server';

/**
 * Changes the queue with an Undo, which only applies while the same entry is still playing
 * (once another song started, the old queue is history). `cleared`: what is still to come of a
 * reopened list stays away too.
 */
const changeQueueWithUndo = (next: Track[], title: string, cleared = false) => {
  const before = usePlayerStore.getState();
  const { queue, index, playId, listTotal } = before;
  before.setQueue(next, index);
  if (cleared) usePlayerStore.setState({ loadingList: null, listTotal: null });
  showSnackbar({
    title,
    icon: 'queue',
    action: {
      label: i18n.t('common:actions.undo'),
      onPress: () => {
        const now = usePlayerStore.getState();
        if (now.playId !== playId) return;
        now.setQueue(queue, index);
        if (cleared) usePlayerStore.setState({ listTotal });
      },
    },
  });
};

const ROW_HEIGHT = 60;
const PLAYED_COUNT = 2;

/** A queued song: tap to play it, × to drop it, drag the handle to move it up or down. */
const QueueRow = ({
  track,
  onPress,
  onRemove,
  onMove,
  onDraggingChange,
  colors,
}: {
  track: Track;
  onPress: () => void;
  onRemove: () => void;
  onMove: (by: number) => void;
  /** Reports the drag to the list, which turns its own scrolling off while it lasts. */
  onDraggingChange: (dragging: boolean) => void;
  colors: ReturnType<typeof useThemeColors>;
}) => {
  const { t } = useTranslation(['player', 'library']);
  const { gesture, style, dragging } = useRowDrag(ROW_HEIGHT, onMove);
  const rowArtUri = useTrackArtwork(track, 140);

  useEffect(() => onDraggingChange(dragging), [dragging, onDraggingChange]);

  return (
    <Animated.View style={[style, dragging && { zIndex: 10 }]}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={t('queuePanel.trackBy', { title: track.title, artist: track.artist })}
        className={cn('flex-row items-center gap-3 px-2 rounded-md', dragging && 'bg-s2 border border-ln2')}
        style={{ height: ROW_HEIGHT }}
      >
        <Artwork uri={rowArtUri} size={44} className="rounded-sm" />
        <View className="flex-1 gap-0.5 min-w-0">
          <View className="flex-row items-center gap-1.5 min-w-0">
            <Text className="text-tm text-t1 shrink" numberOfLines={1}>
              {track.title}
            </Text>
            <SourceGlyph source={sourceOf(track)} />
          </View>
          <Text className="text-bs text-t2" numberOfLines={1}>
            {isAutoplayAdded(track) && <Text className="text-bs text-t3">{t('queuePanel.autoplayPrefix')}</Text>}
            {track.album ? `${track.artist} · ${track.album}` : track.artist}
          </Text>
        </View>
        <IconButton
          icon={<Icon name="close" size={16} color={colors.t3} />}
          size={32}
          onPress={onRemove}
          accessibilityLabel={t('queuePanel.removeTrack', { title: track.title })}
        />
        <DragHandle
          gesture={gesture}
          accessibilityLabel={t('library:playlist.reorderTrack', { title: track.title })}
          onMove={onMove}
        />
      </Pressable>
    </Animated.View>
  );
};

/** A previously played queue entry: dimmed, tap to play again, no drag handle or remove. */
const PlayedRow = ({ track, onPress }: { track: Track; onPress: () => void }) => {
  const { t } = useTranslation('player');
  const rowArtUri = useTrackArtwork(track, 140);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t('queuePanel.trackBy', { title: track.title, artist: track.artist })}
      className="flex-row items-center gap-3 px-2 rounded-md opacity-60"
      style={{ height: ROW_HEIGHT }}
    >
      <Artwork uri={rowArtUri} size={44} className="rounded-sm" />
      <View className="flex-1 gap-0.5 min-w-0">
        <View className="flex-row items-center gap-1.5 min-w-0">
          <Text className="text-tm text-t1 shrink" numberOfLines={1}>
            {track.title}
          </Text>
          <SourceGlyph source={sourceOf(track)} />
        </View>
        <Text className="text-bs text-t2" numberOfLines={1}>
          {track.album ? `${track.artist} · ${track.album}` : track.artist}
        </Text>
      </View>
    </Pressable>
  );
};
