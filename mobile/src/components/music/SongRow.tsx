import React from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from '../ui/Text';
import { Pressable } from '../ui/Pressable';
import { cn } from '../../lib/cn';
import { Track } from '../../data/types';
import { Artwork } from './Artwork';
import { SourceGlyph } from './SourceGlyph';
import { EqualizerBars } from './EqualizerBars';
import { IconButton } from '../ui/IconButton';
import { formatDuration } from '../../lib/format';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';
import Icon from '../ui/Icon';
import { useLibraryStore } from '../../store/library';
import { useTrackMenuStore, type TrackMenuAction } from '../../store/trackMenu';
import { longPress as longPressHaptic } from '../../lib/haptics';
import { usePlayerStore } from '../../store/player';
import { useDownloadsStore } from '../../store/downloads';
import { useTrackArtwork } from '../../store/deviceArt';
import { useThemeColors } from '../../theme';

/** How many rows of a list fade in when it first shows. */
const ENTERING_ROWS = 12;

interface SongRowProps {
  track: Track;
  onPress: () => void;
  /** This row is the current track. Its bars only move while audio is actually playing. */
  isActive?: boolean;
  showArtwork?: boolean;
  showIndex?: boolean;
  index?: number;
  className?: string;
  /** Extra action shown in the long-press menu, e.g. "Remove from playlist". */
  extraAction?: TrackMenuAction;
  /** Drawn at the right end of the row, after the duration and the more button. */
  trailing?: React.ReactNode;
  /** Multi-select mode: whether this track is selected. */
  selected?: boolean;
  /** Multi-select mode toggle handler. When present, tap and long press toggle selection. */
  onToggleSelect?: () => void;
  /** When true, display play count ("N plays") in subtitle (for Most played). */
  showPlayCount?: boolean;
}

export const SongRow = ({
  track,
  onPress,
  isActive = false,
  showArtwork = true,
  showIndex = false,
  index,
  className,
  extraAction,
  trailing,
  selected = false,
  onToggleSelect,
  showPlayCount = false,
}: SongRowProps) => {
  const { t } = useTranslation(['library', 'common', 'player']);
  const favourite = useLibraryStore((s) => !!s.favouriteIds[track.id]);
  // Only the active row cares, so the others never re-render on play/pause.
  const playing = usePlayerStore((s) => isActive && s.isPlaying);
  // A finished download is on this phone too, and plays from it: gold, like a local file.
  const onPhone = useDownloadsStore((s) => s.items[track.id]?.status === 'done' && !s.items[track.id]?.missing);
  const local = track.source === 'local' || onPhone;
  const colors = useThemeColors();
  const accent = local ? colors.gold : colors.acc;
  const artUri = useTrackArtwork(track, 64);

  const inSelectionMode = onToggleSelect !== undefined;
  const baseSubtitle = track.album ? `${track.artist} · ${track.album}` : track.artist;
  const playsText = track.playCount !== undefined ? t('row.playsAria', { count: track.playCount }) : null;
  const subtitle = showPlayCount && playsText ? `${baseSubtitle} · ${playsText}` : baseSubtitle;

  return (
    <Animated.View
      // Only the first screenful fades in: rows a long list mounts while scrolling appear at once,
      // and no row carries a layout animation, which Reanimated would track on every commit.
      entering={
        (index ?? 0) < ENTERING_ROWS
          ? FadeIn.delay((index || 0) * 30)
              .springify()
              .damping(20)
              .reduceMotion(ReduceMotion.System)
          : undefined
      }
    >
      <Pressable
        onPress={inSelectionMode ? onToggleSelect : onPress}
        onLongPress={
          inSelectionMode
            ? onToggleSelect
            : () => {
                longPressHaptic();
                useTrackMenuStore.getState().open(track, { extraAction });
              }
        }
        accessibilityRole={inSelectionMode ? 'checkbox' : 'button'}
        accessibilityState={inSelectionMode ? { checked: !!selected } : undefined}
        accessibilityLabel={t('player:queuePanel.trackBy', { title: track.title, artist: track.artist })}
        accessibilityHint={inSelectionMode ? undefined : t('row.longPressHint')}
        className={cn(
          'flex-row items-center px-2.5 py-2 rounded-md',
          selected ? 'bg-s2 border border-ln' : isActive ? 'bg-s2 border border-ln2' : 'bg-transparent',
          className,
        )}
      >
        {inSelectionMode && (
          <View className="mr-3 items-center justify-center">
            <View
              className={cn(
                'w-5 h-5 rounded-full border items-center justify-center',
                selected ? 'bg-acc border-acc' : 'border-t3 bg-transparent',
              )}
            >
              {selected && <Icon name="check" size={12} color={colors.accink} />}
            </View>
          </View>
        )}

        {showIndex && index !== undefined && !inSelectionMode && (
          <View className="w-[22px] mr-2 items-center justify-center">
            {isActive ? (
              <EqualizerBars isPlaying={playing} color={accent} />
            ) : (
              <Text className="text-t3 text-[12px] text-right font-mono w-full">{index + 1}</Text>
            )}
          </View>
        )}

        {showArtwork && (
          <View className="mr-3">
            <Artwork uri={artUri} size={44} className="rounded-sm" />
          </View>
        )}

        <View className="flex-1 justify-center mr-2 gap-0.5 min-w-0">
          <View className="flex-row items-center gap-1.5 min-w-0">
            <Text
              numberOfLines={1}
              className={cn('text-tm font-medium shrink', isActive ? (local ? 'text-goldtx' : 'text-acc') : 'text-t1')}
            >
              {track.title}
            </Text>
            <SourceGlyph source={local ? 'local' : 'server'} size={18} />
            {favourite && <Icon name="heart-filled" size={12} color={accent} />}
          </View>
          <Text numberOfLines={1} className="text-t2 text-bs">
            {subtitle}
          </Text>
        </View>

        {track.durationMs ? (
          <Text className="text-t3 text-mono-s font-mono mr-1">{formatDuration(track.durationMs)}</Text>
        ) : null}

        {!inSelectionMode && (
          <IconButton
            icon={<Icon name="more" size={16} color={colors.t3} />}
            size={32}
            onPress={() => useTrackMenuStore.getState().open(track, { extraAction })}
            accessibilityLabel={t('common:card.moreOptionsFor', { title: track.title })}
          />
        )}

        {trailing}
      </Pressable>
    </Animated.View>
  );
};
