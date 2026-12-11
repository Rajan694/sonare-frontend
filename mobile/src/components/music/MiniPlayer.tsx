import React from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Text } from '../ui/Text';
import { Pressable } from '../ui/Pressable';
import { useNavigation } from '@react-navigation/native';
import { cn } from '../../lib/cn';
import { useModeStore } from '../../store/mode';
import { usePlayerStore } from '../../store/player';
import { toggleFavouriteOrSay, useLibraryStore } from '../../store/library';
import { Artwork } from './Artwork';
import { SourceGlyph } from './SourceGlyph';
import { RAIL_WIDTH, useWideLayout } from '../../lib/wideLayout';
import { useTrackArtwork } from '../../store/deviceArt';
import { IconButton } from '../ui/IconButton';
import Icon from '../ui/Icon';
import { PanGestureHandler, PanGestureHandlerGestureEvent } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDownloadsStore } from '../../store/downloads';
import { requireAccount } from '../../data/accountGate';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import { springs } from '../../lib/motion';
import { tap as tapHaptic } from '../../lib/haptics';
import { useTheme, useThemeColors } from '../../theme';
import { GlassBlur, GLASS_MINI_TINT } from '../../theme/GlassBlur';

const THRESHOLD = -50;

export const MiniPlayer = () => {
  const navigation = useNavigation<any>();
  const { t } = useTranslation(['player', 'common', 'library']);
  const theme = useTheme();
  const colors = useThemeColors();
  // No blur on mobile: Glass uses a dark translucent fill and a top highlight instead.
  const glass = theme.id === 'glass';
  const brutal = theme.id === 'brutal';
  const mode = useModeStore((state) => state.mode);
  const currentTrack = usePlayerStore((state) => state.currentTrack);
  const isPlaying = usePlayerStore((state) => state.isPlaying);
  const setIsPlaying = usePlayerStore((state) => state.setIsPlaying);
  const error = usePlayerStore((state) => state.error);
  const playNext = usePlayerStore((state) => state.playNext);
  const artUri = useTrackArtwork(currentTrack, 140);
  const favourite = useLibraryStore((s) => (currentTrack ? !!s.favouriteIds[currentTrack.id] : false));
  // A finished download plays from the phone.
  const onPhone = useDownloadsStore(
    (s) => !!currentTrack && s.items[currentTrack.id]?.status === 'done' && !s.items[currentTrack.id]?.missing,
  );

  const translateY = useSharedValue(0);
  const reduceMotion = useReducedMotion();
  const insets = useSafeAreaInsets();
  const wide = useWideLayout();

  const handleGestureEnd = (event: PanGestureHandlerGestureEvent) => {
    const { translationY, velocityY } = event.nativeEvent;

    // Swipe up: open Now Playing at once; the shared-element morph carries the artwork there.
    if (translationY < THRESHOLD || velocityY < -500) {
      tapHaptic();
      translateY.value = 0;
      navigation.navigate('NowPlaying');
    } else {
      translateY.value = withSpring(0, springs.snapBack);
    }
  };

  const handleGestureEvent = (event: PanGestureHandlerGestureEvent) => {
    // Allow only swipe up
    if (event.nativeEvent.translationY < 0) {
      translateY.value = event.nativeEvent.translationY;
    }
  };

  const animatedStyle = useAnimatedStyle(() => {
    return {
      transform: [{ translateY: translateY.value }],
    };
  });

  const AnimatedViewComponent = Animated.View as any;

  if (!currentTrack) return null;

  const isGold = mode === 'offline' || currentTrack.source === 'local';

  return (
    <PanGestureHandler onGestureEvent={handleGestureEvent as any} onEnded={handleGestureEnd as any}>
      <AnimatedViewComponent
        style={[
          animatedStyle,
          // Phones: above the bottom tab bar. Tablets: at the bottom, beside the navigation rail.
          wide
            ? {
                bottom: insets.bottom,
                left: RAIL_WIDTH + insets.left,
                paddingLeft: 10,
                paddingRight: 10 + insets.right,
              }
            : { bottom: 64 + insets.bottom, paddingLeft: 10 + insets.left, paddingRight: 10 + insets.right },
          glass && {
            backgroundColor: 'transparent',
            borderTopColor: 'rgba(255,255,255,0.12)',
          },
          brutal && {
            backgroundColor: '#ffffff',
            borderTopWidth: 2,
            borderTopColor: '#111111',
          },
        ]}
        className={cn(
          'absolute inset-x-0 h-[64px] flex-row items-center px-2.5 z-50',
          brutal ? 'bg-[#ffffff] border-t-2 border-[#111111]' : 'bg-s2 border-t border-ln2',
        )}
      >
        {glass && <GlassBlur tint={GLASS_MINI_TINT} testID="mini-player-glass" />}
        <MiniProgress gold={isGold} />
        {glass && (
          <View
            pointerEvents="none"
            className="absolute top-0 left-0 right-0 h-px"
            style={{ backgroundColor: 'rgba(255,255,255,0.24)' }}
          />
        )}

        <Pressable
          onPress={() => navigation.navigate('NowPlaying')}
          accessibilityRole="button"
          accessibilityLabel={t('bottomPlayer.openNowPlaying')}
          className="flex-row items-center gap-3 flex-1 min-w-0 mr-1"
        >
          <Artwork
            uri={artUri}
            size={44}
            rings
            className="rounded-sm"
            sharedTransitionTag={reduceMotion ? undefined : `artwork-${currentTrack.id}`}
          />
          <View className="flex-1 gap-0.5 justify-center min-w-0">
            <View className="flex-row items-center gap-1.5 min-w-0">
              <Text numberOfLines={1} className="text-t1 text-tm font-medium shrink">
                {currentTrack.title}
              </Text>
              <SourceGlyph source={onPhone ? 'local' : currentTrack.source} size={18} />
            </View>
            <Text numberOfLines={1} className="text-t2 text-bs">
              {currentTrack.artist}
            </Text>
          </View>
        </Pressable>

        <View className="flex-row items-center gap-0.5">
          <IconButton
            icon={
              <Icon
                name={favourite ? 'heart-filled' : 'heart'}
                size={18}
                color={favourite ? (isGold ? colors.goldtx : colors.acc) : colors.t2}
              />
            }
            size={32}
            onPress={() => {
              if (!currentTrack) return;
              requireAccount(t('library:account.saveSongs'), () => toggleFavouriteOrSay(currentTrack));
            }}
            accessibilityLabel={favourite ? t('bottomPlayer.removeFromFavourites') : t('bottomPlayer.addToFavourites')}
          />
          <IconButton
            icon={
              error ? (
                <Icon name="refresh" size={20} color={colors.red} />
              ) : (
                <Icon name={isPlaying ? 'pause' : 'play'} size={20} color={colors.t1} />
              )
            }
            size={40}
            onPress={() => (error ? usePlayerStore.getState().retry() : setIsPlaying(!isPlaying))}
            accessibilityLabel={
              error ? t('common:actions.retry') : isPlaying ? t('bottomPlayer.pause') : t('bottomPlayer.play')
            }
          />
          <IconButton
            icon={<Icon name="skip-forward" size={18} color={colors.t1} />}
            size={32}
            onPress={() => playNext()}
            accessibilityLabel={t('bottomPlayer.nextTrack')}
          />
        </View>
      </AnimatedViewComponent>
    </PanGestureHandler>
  );
};

/** The thin progress line on top; it follows the position by itself so the rest of the mini player doesn't redraw. */
const MiniProgress = ({ gold }: { gold: boolean }) => {
  const progress = usePlayerStore((state) => (state.durationMs ? Math.min(1, state.positionMs / state.durationMs) : 0));
  return (
    <View className="absolute -top-[1px] left-0 right-0 h-[2px] bg-ln2">
      <View className={cn('h-full', gold ? 'bg-gold' : 'bg-acc')} style={{ width: `${progress * 100}%` }} />
    </View>
  );
};
